import React, { useState, useEffect, useRef } from 'react';
import { tournamentsDB, teamsDB, matchesDB, groundsDB, playersDB } from '../utils/db';
import { fetchPublicTournaments, fetchPublicMatches } from '../utils/syncService';
import { splitTeamsIntoGroups } from '../utils/tournamentUtils';
import { Button, Card, Input, EmptyState, TeamAvatar, ConfirmDialog } from '../components/Common';
import { useToast } from '../components/Feedback';
import { generateId } from '../utils/utils';
import { uploadImage } from '../utils/uploadImage';
import './Tournaments.css';

const normalizeArea = (value) => String(value || '').trim().toLocaleLowerCase();

export const Tournaments = ({ onSelectTournament, user, userProfile, initialCreate = false, onBack }) => {
    const [tournaments, setTournaments] = useState([]);
    const [matches, setMatches] = useState([]);
    const [grounds, setGrounds] = useState([]);
    const [areaCity, setAreaCity] = useState(userProfile?.city || '');
    const [activeStatusTab, setActiveStatusTab] = useState('LIVE');
    const [showCreateForm, setShowCreateForm] = useState(false);
    const [availableTeams, setAvailableTeams] = useState([]);
    const [quickTeamName, setQuickTeamName] = useState('');
    const [isAddingQuickTeam, setIsAddingQuickTeam] = useState(false);
    const [isUploadingBanner, setIsUploadingBanner] = useState(false);
    const [isCreatingTournament, setIsCreatingTournament] = useState(false);
    const [tournamentIdPendingDelete, setTournamentIdPendingDelete] = useState(null);
    const [isDeletingTournament, setIsDeletingTournament] = useState(false);
    const [formError, setFormError] = useState('');
    const { showToast } = useToast();
    const bannerUploadVersion = useRef(0);
    const [newTournament, setNewTournament] = useState({
        name: '',
        description: '',
        bannerUrl: '',
        selectedTeamIds: [],
        format: 'LEAGUE',
        numGroups: 2,
        themeColor: '#4f46e5',
        matchFormat: 'T20',
        matchOvers: 20,
        ballType: 'TENNIS',
        organizerName: '',
        organizerContact: '',
        season: '',
        groundName: '',
        groundLocation: '',
        startDate: '',
        endDate: ''
    });

    const presetColors = [
        '#4f46e5', '#22c55e', '#ef4444', '#3b82f6', '#f59e0b', '#8b5cf6', '#ec4899', '#06b6d4'
    ];

    useEffect(() => {
        const loadMatchLocations = async () => {
            const [allMatches, allGrounds] = await Promise.all([matchesDB.getPublicTournamentMatches(), groundsDB.getAll()]);
            setMatches(allMatches || []);
            setGrounds(allGrounds || []);
            let city = userProfile?.city || '';
            if (!city && userProfile?.mobileNumber) {
                const player = await playersDB.getByPhoneNumber(userProfile.mobileNumber);
                city = player?.city || player?.cityName || '';
            }
            setAreaCity(city);
        };

        loadTournaments();
        loadTeams();
        loadMatchLocations();
    }, [userProfile?.city, userProfile?.mobileNumber]);

    const loadTournaments = async () => {
        const localData = await tournamentsDB.getPublicAll();
        setTournaments(localData || []);

        const [cloudTournaments, cloudMatches] = await Promise.all([
            fetchPublicTournaments(),
            fetchPublicMatches()
        ]);
        if (Array.isArray(cloudTournaments)) {
            await tournamentsDB.cachePublic(cloudTournaments);
            const mergedData = await tournamentsDB.getPublicAll();
            setTournaments(mergedData || []);
        }
        if (Array.isArray(cloudMatches)) {
            await matchesDB.cachePublicMatches(cloudMatches);
            const mergedMatches = await matchesDB.getPublicTournamentMatches();
            setMatches(mergedMatches || []);
        }
    };

    const loadTeams = async () => {
        const data = await teamsDB.getAll();
        setAvailableTeams(data);
    };

    const handleCreate = async (e) => {
        e.preventDefault();
        setFormError('');
        const isGroupLeague = newTournament.format === 'LEAGUE_KNOCKOUT';
        const minTeams = isGroupLeague ? (newTournament.numGroups * 2) : 2;

        if (!newTournament.name.trim()) {
            setFormError('Please enter a tournament name.');
            return;
        }
        if (newTournament.selectedTeamIds.length < minTeams) {
            setFormError(`Please select at least ${minTeams} teams for this format.`);
            return;
        }
        if (newTournament.startDate && newTournament.endDate && new Date(newTournament.endDate) < new Date(newTournament.startDate)) {
            setFormError('Tournament end date must be on or after the start date.');
            return;
        }

        const selectedTeams = availableTeams.filter(t => newTournament.selectedTeamIds.includes(t.id));
        if (selectedTeams.length < minTeams) {
            setFormError('Some selected teams are no longer available. Refresh the team list and try again.');
            return;
        }

        setIsCreatingTournament(true);
        try {
            const localPlayers = await playersDB.getAll().catch(() => []);
            const localPlayerNames = Object.fromEntries(
                (localPlayers || [])
                    .filter(p => p?.id && (p.fullName || p.name))
                    .map(p => [p.id, p.fullName || p.name])
            );
            const enrichedSelectedTeams = selectedTeams.map(team => {
                const nextNames = { ...(team.playerNames || {}) };
                (team.players || []).forEach(ref => {
                    const id = typeof ref === 'string' ? ref : ref?.id || ref?.resolvedPlayer?.id;
                    const refName = typeof ref === 'object' ? (ref?.fullName || ref?.name || ref?.resolvedPlayer?.fullName || ref?.resolvedPlayer?.name) : '';
                    const resolvedName = refName || localPlayerNames[id];
                    if (id && resolvedName && !nextNames[id]) {
                        nextNames[id] = resolvedName;
                    }
                });
                return { ...team, playerNames: nextNames };
            });

            let groups = [];
            if (newTournament.format === 'LEAGUE_KNOCKOUT') {
                groups = splitTeamsIntoGroups(enrichedSelectedTeams, newTournament.numGroups);
            }

            const tournament = {
            id: `tour-${Date.now()}`,
            name: newTournament.name,
            description: newTournament.description,
            bannerUrl: isUploadingBanner ? '' : newTournament.bannerUrl,
            type: newTournament.format,
            format: newTournament.format === 'LEAGUE_KNOCKOUT' ? 'GROUPS_KNOCKOUT' : newTournament.format,
            matchFormat: newTournament.matchFormat,
            matchOvers: Math.max(1, Math.min(50, Number(newTournament.matchOvers) || 20)),
            ballType: newTournament.ballType,
            organizerName: newTournament.organizerName,
            organizerContact: newTournament.organizerContact,
            season: newTournament.season,
            groundName: newTournament.groundName,
            groundLocation: newTournament.groundLocation,
            venue: newTournament.groundLocation || newTournament.groundName,
            startDate: newTournament.startDate || null,
            endDate: newTournament.endDate || null,
            teams: enrichedSelectedTeams,
            groups: groups,
            fixtures: [],
            themeColor: newTournament.themeColor,
            currentStage: newTournament.format === 'LEAGUE' || newTournament.format === 'KNOCKOUT' ? newTournament.format : 'GROUP_STAGE',
            isPublic: true,
            ownerUid: user?.uid || null,
            createdAt: new Date().toISOString()
            };

            await tournamentsDB.save(tournament);
            if (isUploadingBanner) {
                // Banner images are optional; a slow upload should not block tournament creation.
                bannerUploadVersion.current += 1;
                setIsUploadingBanner(false);
            }
            setNewTournament({ name: '', description: '', bannerUrl: '', selectedTeamIds: [], format: 'LEAGUE', numGroups: 2, themeColor: '#4f46e5', matchFormat: 'T20', matchOvers: 20, ballType: 'TENNIS', organizerName: '', organizerContact: '', season: '', groundName: '', groundLocation: '', startDate: '', endDate: '' });
            setShowCreateForm(false);
            await loadTournaments();
            if (initialCreate && onSelectTournament) {
                onSelectTournament(tournament);
            } else if (tournament.startDate && new Date(tournament.startDate).setHours(0, 0, 0, 0) > new Date().setHours(0, 0, 0, 0)) {
                setActiveStatusTab('UPCOMING');
            }
        } catch (error) {
            console.error('Tournament creation failed:', error);
            showToast('Could not create the tournament. Please try again.', 'error');
        } finally {
            setIsCreatingTournament(false);
        }
    };

    const toggleTeamSelection = (teamId) => {
        setNewTournament(prev => ({
            ...prev,
            selectedTeamIds: prev.selectedTeamIds.includes(teamId)
                ? prev.selectedTeamIds.filter(id => id !== teamId)
                : [...prev.selectedTeamIds, teamId]
        }));
    };

    const tournamentHasFixtureInTab = (tournament) => {
        const fixtures = tournament.fixtures || [];
        const tournamentMatches = matches.filter(match => match.tournamentId === tournament.id);
        const areaMatches = (fixture, match) => {
            if (!user || (user?.uid && tournament.ownerUid === user.uid)) return true;
            const area = normalizeArea(areaCity);
            if (!area) return false;
            const venues = [fixture?.venue, match?.venue, tournament.groundLocation, tournament.venue]
                .map(normalizeArea)
                .filter(Boolean);
            return venues.some(venue => {
                const ground = grounds.find(item => normalizeArea(item.name) === venue);
                return ground ? normalizeArea(ground.city) === area : venue.includes(area);
            });
        };
        const finalMatch = tournamentMatches.find(match => match.stage === 'FINAL' && match.status === 'COMPLETED');
        const hasWinner = Boolean(finalMatch && (
            finalMatch.winnerName ||
            (finalMatch.winnerId && !['TIE', 'NO_RESULT'].includes(finalMatch.winnerId) && (tournament.teams || []).some(team => team.id === finalMatch.winnerId))
        ));
        const hasStartedMatch = tournamentMatches.some(match => match.status === 'LIVE' || match.status === 'COMPLETED');
        const startDate = tournament.startDate || tournament.date;
        const startsInFuture = Boolean(startDate && new Date(startDate).setHours(0, 0, 0, 0) > new Date().setHours(0, 0, 0, 0) && !hasStartedMatch);
        const tournamentTab = hasWinner ? 'PAST' : startsInFuture ? 'UPCOMING' : 'LIVE';
        if (tournamentTab !== activeStatusTab) return false;

        if (!fixtures.length) return areaMatches(null, tournamentMatches[0]);
        return fixtures.some(fixture => {
            const match = tournamentMatches.find(item => item.fixtureId === fixture.id || item.id === fixture.matchId);
            return areaMatches(fixture, match);
        });
    };

    const handleQuickAddTeam = async () => {
        setFormError('');
        const name = quickTeamName.trim();
        if (!name) {
            setFormError("Enter a team name first.");
            return;
        }

        const exists = availableTeams.some(t => t.name?.toLowerCase() === name.toLowerCase());
        if (exists) {
            setFormError("A team with this name already exists.");
            return;
        }

        setIsAddingQuickTeam(true);
        try {
            const team = {
                id: generateId(),
                name,
                logoUrl: '',
                color: presetColors[Math.floor(Math.random() * presetColors.length)],
                players: [],
                ownerUid: null,
                createdAt: Date.now(),
                updatedAt: Date.now()
            };

            await teamsDB.add(team);
            const updatedTeams = await teamsDB.getAll();
            setAvailableTeams(updatedTeams || []);
            setNewTournament(prev => ({
                ...prev,
                selectedTeamIds: prev.selectedTeamIds.includes(team.id)
                    ? prev.selectedTeamIds
                    : [...prev.selectedTeamIds, team.id]
            }));
            setQuickTeamName('');
        } catch (err) {
            console.error("Quick add team failed:", err);
            showToast("Failed to add team.", 'error');
        } finally {
            setIsAddingQuickTeam(false);
        }
    };

    return (
        <div className={`tournaments-page${initialCreate ? ' tournament-create-page' : ''}`}>
            {!initialCreate && <div className="section-header tournaments-header" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '12px', flexWrap: 'wrap', marginBottom: '1.5rem' }}>
                <h2 style={{ margin: 0 }}>Tournaments</h2>
                <Button onClick={() => setShowCreateForm(true)} style={{ whiteSpace: 'nowrap', flexShrink: 0, padding: '10px 16px', fontSize: '0.88rem' }}>+ New Tournament</Button>
            </div>}

            {(initialCreate || showCreateForm) && (
                <div className={initialCreate ? 'tournament-create-screen' : 'modal-overlay'}>
                    <Card className={`${initialCreate ? 'tournament-create-card' : 'modal-content tournament-create-modal'}`}>
                        {initialCreate && <Button type="button" variant="secondary" onClick={() => onBack?.()}>Back to Home</Button>}
                        <h3>Create Tournament</h3>
                        <form onSubmit={handleCreate}>
                            <Input
                                label="Tournament Name"
                                value={newTournament.name}
                                onChange={(e) => setNewTournament({ ...newTournament, name: e.target.value })}
                                placeholder="e.g. Summer Cup 2026"
                                required
                            />

                            <div className="form-group" style={{ marginTop: '1rem' }}>
                                <label style={{ display: 'block', marginBottom: '0.5rem', fontSize: '0.9rem' }}>Match Format</label>
                                <select className="custom-textarea" style={{ padding: '8px' }} value={newTournament.matchFormat} onChange={e => {
                                    const matchFormat = e.target.value;
                                    const defaults = { T10: 10, T20: 20, ODI: 50, TEST: 50, CUSTOM: 20 };
                                    setNewTournament(current => ({ ...current, matchFormat, matchOvers: defaults[matchFormat] }));
                                }}>
                                    <option value="T10">T10</option>
                                    <option value="T20">T20</option>
                                    <option value="ODI">ODI</option>
                                    <option value="TEST">Test</option>
                                    <option value="CUSTOM">Custom</option>
                                </select>
                            </div>

                            <Input label="Match Overs" type="number" min="1" max="50" value={newTournament.matchOvers} onChange={e => setNewTournament({ ...newTournament, matchOvers: e.target.value })} required />

                            <div className="form-group" style={{ marginTop: '1rem' }}>
                                <label style={{ display: 'block', marginBottom: '0.5rem', fontSize: '0.9rem' }}>Ball Type</label>
                                <select className="custom-textarea" style={{ padding: '8px' }} value={newTournament.ballType} onChange={e => setNewTournament({ ...newTournament, ballType: e.target.value })}>
                                    <option value="TENNIS">Tennis Ball</option>
                                    <option value="LEATHER">Leather Ball</option>
                                </select>
                            </div>

                            <Input label="Organizer Name" value={newTournament.organizerName} onChange={e => setNewTournament({ ...newTournament, organizerName: e.target.value })} />
                            <Input label="Organizer Contact" type="tel" value={newTournament.organizerContact} onChange={e => setNewTournament({ ...newTournament, organizerContact: e.target.value })} />
                            <Input label="Season / Edition" value={newTournament.season} onChange={e => setNewTournament({ ...newTournament, season: e.target.value })} placeholder="e.g. Season 1" />

                            <Input label="Ground Name" value={newTournament.groundName} onChange={e => setNewTournament({ ...newTournament, groundName: e.target.value })} />
                            <Input label="Ground Location / Area" value={newTournament.groundLocation} onChange={e => setNewTournament({ ...newTournament, groundLocation: e.target.value })} placeholder="City or area" />

                            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
                                <Input label="Tournament Start Date" type="date" value={newTournament.startDate} onChange={e => setNewTournament({ ...newTournament, startDate: e.target.value })} />
                                <Input label="Tournament End Date" type="date" value={newTournament.endDate} onChange={e => setNewTournament({ ...newTournament, endDate: e.target.value })} />
                            </div>

                            <div className="form-group" style={{ marginTop: '1rem' }}>
                                <label style={{ display: 'block', marginBottom: '0.5rem', fontSize: '0.9rem' }}>Tournament Description</label>
                                <textarea className="custom-textarea" rows={3} value={newTournament.description} onChange={e => setNewTournament({ ...newTournament, description: e.target.value })} placeholder="Tell players about this tournament" />
                            </div>

                            <div className="form-group" style={{ marginTop: '1rem' }}>
                                <label style={{ display: 'block', marginBottom: '0.5rem', fontSize: '0.9rem' }}>Tournament Logo / Banner</label>
                                <input type="file" accept="image/*" onChange={async event => {
                                    const file = event.target.files?.[0];
                                    if (!file) return;
                                    if (file.size > 5 * 1024 * 1024) {
                                        setFormError('Image must be under 5MB.');
                                        event.target.value = '';
                                        return;
                                    }
                                    setFormError('');
                                    const uploadVersion = ++bannerUploadVersion.current;
                                    setIsUploadingBanner(true);
                                    try {
                                        const bannerUrl = await uploadImage(file, 'tournamentBanners');
                                        if (bannerUploadVersion.current === uploadVersion) setNewTournament(current => ({ ...current, bannerUrl }));
                                    } catch (error) {
                                        console.error('Tournament banner upload failed:', error);
                                        if (bannerUploadVersion.current === uploadVersion) showToast('Could not upload the tournament image. You can still create the tournament without it.', 'warning');
                                    } finally {
                                        if (bannerUploadVersion.current === uploadVersion) setIsUploadingBanner(false);
                                    }
                                }} />
                                {isUploadingBanner && <small>Uploading image… You can create the tournament now; the banner will be skipped if upload is still in progress.</small>}
                                {newTournament.bannerUrl && <img src={newTournament.bannerUrl} alt="Tournament banner preview" style={{ display: 'block', marginTop: 10, maxWidth: '100%', maxHeight: 140, borderRadius: 10, objectFit: 'cover' }} />}
                            </div>

                            <div className="form-group" style={{ marginTop: '1rem' }}>
                                <label style={{ display: 'block', marginBottom: '0.5rem', fontSize: '0.9rem' }}>Tournament Type</label>
                                <select
                                    className="custom-textarea"
                                    style={{ padding: '8px' }}
                                    value={newTournament.format}
                                    onChange={(e) => setNewTournament({ ...newTournament, format: e.target.value })}
                                >
                                    <option value="LEAGUE">League</option>
                                    <option value="KNOCKOUT">Knockout</option>
                                    <option value="LEAGUE_KNOCKOUT">League + Knockout</option>
                                </select>
                            </div>

                            {newTournament.format === 'LEAGUE_KNOCKOUT' && (
                                <div className="form-group" style={{ marginTop: '1rem' }}>
                                    <label style={{ display: 'block', marginBottom: '0.5rem', fontSize: '0.9rem' }}>Number of Groups</label>
                                    <select
                                        className="custom-textarea"
                                        style={{ padding: '8px' }}
                                        value={newTournament.numGroups}
                                        onChange={(e) => setNewTournament({ ...newTournament, numGroups: parseInt(e.target.value) })}
                                    >
                                        <option value={2}>2 Groups</option>
                                        <option value={4}>4 Groups</option>
                                    </select>
                                    <p style={{ fontSize: '0.75rem', color: 'var(--text-secondary)', marginTop: '4px' }}>
                                        Teams will be split evenly. Top 2 from each group qualify for Semi-Finals.
                                    </p>
                                </div>
                            )}

                            <div className="form-group" style={{ marginTop: '1rem' }}>
                                <label style={{ display: 'block', marginBottom: '0.8rem', fontSize: '0.9rem' }}>Tournament Theme Color</label>
                                <div style={{ display: 'flex', flexWrap: 'wrap', gap: '10px' }}>
                                    {presetColors.map(c => (
                                        <button
                                            key={c}
                                            type="button"
                                            onClick={() => setNewTournament({ ...newTournament, themeColor: c })}
                                            style={{
                                                width: '32px',
                                                height: '32px',
                                                borderRadius: '8px',
                                                background: c,
                                                border: newTournament.themeColor === c ? '2px solid white' : '2px solid transparent',
                                                cursor: 'pointer',
                                                transition: 'transform 0.2s',
                                                transform: newTournament.themeColor === c ? 'scale(1.1)' : 'scale(1)'
                                            }}
                                        />
                                    ))}
                                </div>
                            </div>


                            <div className="form-group" style={{ marginTop: '1.5rem' }}>
                                <label style={{ display: 'block', marginBottom: '0.8rem', fontSize: '0.9rem', color: 'var(--text-secondary)' }}>
                                    Select Teams (Min {newTournament.format === 'LEAGUE_KNOCKOUT' ? (newTournament.numGroups * 2) : 2})
                                </label>
                                <div style={{ display: 'grid', gridTemplateColumns: '1fr auto', gap: '8px', marginBottom: '10px' }}>
                                    <input
                                        type="text"
                                        className="custom-textarea"
                                        style={{ padding: '10px' }}
                                        placeholder="Quick add team (e.g. Titans)"
                                        value={quickTeamName}
                                        onChange={(e) => setQuickTeamName(e.target.value)}
                                        disabled={isAddingQuickTeam}
                                    />
                                    <Button
                                        type="button"
                                        onClick={handleQuickAddTeam}
                                        disabled={isAddingQuickTeam}
                                        style={{ minWidth: '120px' }}
                                    >
                                        {isAddingQuickTeam ? 'Adding...' : '+ Add Team'}
                                    </Button>
                                </div>
                                {availableTeams.length === 0 ? (
                                    <div style={{ padding: '20px', textAlign: 'center', background: 'rgba(255,255,255,0.05)', borderRadius: '12px', border: '1px dashed var(--glass-border)' }}>
                                        <p style={{ color: 'var(--text-secondary)', marginBottom: '10px' }}>No teams found.</p>
                                        <p style={{ color: 'var(--text-secondary)', margin: 0, fontSize: '0.8rem' }}>Use Quick Add Team above to create one now.</p>
                                    </div>
                                ) : (
                                    <div className="team-selection-grid" style={{ display: 'flex', flexWrap: 'wrap', gap: '10px' }}>
                                        {availableTeams.map(team => (
                                            <div
                                                key={team.id}
                                                className={`team-chip ${newTournament.selectedTeamIds.includes(team.id) ? 'selected' : ''}`}
                                                onClick={() => toggleTeamSelection(team.id)}
                                                style={{
                                                    display: 'flex',
                                                    alignItems: 'center',
                                                    gap: '6px',
                                                    borderColor: newTournament.selectedTeamIds.includes(team.id) ? (team.color || 'var(--primary)') : 'var(--glass-border)',
                                                    background: newTournament.selectedTeamIds.includes(team.id) ? `${team.color || 'var(--primary)'}22` : 'transparent'
                                                }}
                                            >
                                                <TeamAvatar name={team.name} logoUrl={team.logoUrl} color={team.color} size="24px" fontSize="0.6rem" />
                                                {team.name}
                                            </div>
                                        ))}
                                    </div>
                                )}
                            </div>

                            {formError && (
                                <div className="error-banner" role="alert" style={{ background: 'rgba(239, 68, 68, 0.1)', color: 'var(--error)', padding: '10px 12px', borderRadius: '8px', marginTop: '1rem', border: '1px solid var(--error)', fontSize: '0.85rem' }}>
                                    {formError}
                                </div>
                            )}

                            <div className="form-actions" style={{ display: 'flex', gap: '12px', marginTop: '2rem' }}>
                                <Button type="button" variant="secondary" style={{ flex: 1 }} onClick={() => initialCreate ? onBack?.() : setShowCreateForm(false)}>Cancel</Button>
                                <Button type="submit" style={{ flex: 1 }} disabled={isCreatingTournament}>
                                    {isCreatingTournament ? 'Creating...' : 'Create Tournament'}
                                </Button>
                            </div>
                        </form>
                    </Card>
                </div>
            )}

            {!initialCreate && <><div role="tablist" aria-label="Tournament match categories" style={{ display: 'flex', gap: 8, marginBottom: 20 }}>
                {[
                    ['LIVE', 'Live'],
                    ['UPCOMING', 'Upcoming'],
                    ['PAST', 'Past']
                ].map(([tab, label]) => (
                    <button
                        key={tab}
                        type="button"
                        role="tab"
                        aria-selected={activeStatusTab === tab}
                        onClick={() => setActiveStatusTab(tab)}
                        style={{
                            flex: 1,
                            padding: '11px 12px',
                            borderRadius: 12,
                            border: activeStatusTab === tab ? '2px solid var(--selected-text, #15803D)' : '1px solid var(--card-gray, #E5E7EB)',
                            background: activeStatusTab === tab ? 'var(--selected-bg, #EAFCE8)' : 'var(--card-bg, #FFFFFF)',
                            color: activeStatusTab === tab ? 'var(--selected-text, #15803D)' : 'var(--text-primary, #111827)',
                            fontWeight: 700,
                            cursor: 'pointer'
                        }}
                    >
                        {label}
                    </button>
                ))}
            </div>

            <div className="tournament-list">
                {tournaments.length === 0 ? (
                    <EmptyState
                        icon="🏆"
                        title="No tournaments yet"
                        description="Create one to start a league!"
                    >
                        <Button onClick={() => setShowCreateForm(true)}>+ New Tournament</Button>
                    </EmptyState>
                ) : tournaments.filter(tournamentHasFixtureInTab).length === 0 ? (
                    <EmptyState
                        title={user && !areaCity ? 'Add your city to see local tournaments.' : `No ${activeStatusTab.toLowerCase()} tournaments in your area.`}
                        description="Tournaments with matches in your area will appear here."
                    />
                ) : (
                    tournaments.filter(tournamentHasFixtureInTab).map(tournament => (
                        <TournamentCard
                            key={tournament.id}
                            tournament={tournament}
                            canManage={Boolean(user?.uid && tournament.ownerUid === user.uid)}
                            onClick={() => onSelectTournament(tournament)}
                            onDelete={(id) => setTournamentIdPendingDelete(id)}
                        />
                    ))
                )}
            </div></>}

            <ConfirmDialog
                isOpen={Boolean(tournamentIdPendingDelete)}
                title="Delete Tournament"
                message="Are you sure you want to delete this tournament? This action cannot be undone."
                confirmLabel="Delete Tournament"
                variant="destructive"
                isProcessing={isDeletingTournament}
                onCancel={() => setTournamentIdPendingDelete(null)}
                onConfirm={async () => {
                    if (!tournamentIdPendingDelete) return;
                    setIsDeletingTournament(true);
                    try {
                        await tournamentsDB.delete(tournamentIdPendingDelete);
                        setTournamentIdPendingDelete(null);
                        await loadTournaments();
                    } finally {
                        setIsDeletingTournament(false);
                    }
                }}
            />
        </div>
    );
};

const TournamentCard = ({ tournament, onClick, onDelete, canManage }) => {
    const [stats, setStats] = useState({
        completed: 0,
        live: 0,
        total: tournament.fixtures.length,
        winnerName: null,
        winnerLabel: null
    });

    useEffect(() => {
        const fetchStats = async () => {
            const allMatches = await matchesDB.getPublicTournamentMatches();
            const tournamentMatches = allMatches.filter(m => m.tournamentId === tournament.id);
            const completed = tournamentMatches.filter(m => m.status === 'COMPLETED').length;
            const live = tournamentMatches.filter(m => m.status === 'LIVE').length;

            let winnerName = null;
            let winnerLabel = null;
            const finalMatch = tournamentMatches.find(m => m.stage === 'FINAL' && m.status === 'COMPLETED');
            if (finalMatch) {
                if (finalMatch.winnerName) {
                    winnerName = finalMatch.winnerName;
                } else if (finalMatch.winnerId && finalMatch.winnerId !== 'TIE' && finalMatch.winnerId !== 'NO_RESULT') {
                    const winningTeam = (tournament.teams || []).find(t => t.id === finalMatch.winnerId);
                    winnerName = winningTeam?.name || null;
                }

                if (!winnerName && finalMatch.winnerId === 'TIE') winnerLabel = 'Match Tied';
                if (!winnerName && finalMatch.winnerId === 'NO_RESULT') winnerLabel = 'No Result';
            }

            setStats({
                completed,
                live,
                total: tournament.fixtures.length,
                winnerName,
                winnerLabel
            });
        };
        fetchStats();
    }, [tournament.id, tournament.fixtures.length, tournament.teams]);

    const progress = (stats.completed / (stats.total || 1)) * 100;

    let statusLabel = 'Upcoming';
    let statusClass = 'status-upcoming';

    if (stats.winnerName) {
        statusLabel = 'Completed';
        statusClass = 'status-finished';
    } else if (tournament.startDate && new Date(tournament.startDate).setHours(0, 0, 0, 0) > new Date().setHours(0, 0, 0, 0) && stats.completed === 0 && stats.live === 0) {
        statusLabel = 'Upcoming';
        statusClass = 'status-upcoming';
    } else if (stats.total > 0 || stats.completed > 0 || stats.live > 0) {
        statusLabel = 'Ongoing';
        statusClass = 'status-live';
    }

    return (
        <Card
            className="clickable"
            onClick={onClick}
            style={{
                marginBottom: '1rem',
                cursor: 'pointer',
                borderLeft: `4px solid ${tournament.themeColor || 'var(--primary)'}`
            }}
        >
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start' }}>
                <div style={{ flex: 1 }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: '10px', marginBottom: '8px' }}>
                        {tournament.bannerUrl && <img src={tournament.bannerUrl} alt="" style={{ width: 42, height: 42, borderRadius: 8, objectFit: 'cover' }} />}
                        <div>
                            <h3 style={{ margin: 0 }}>{tournament.name}</h3>
                            {tournament.season && <small style={{ color: 'var(--text-secondary)' }}>{tournament.season}</small>}
                        </div>
                        <span className={`tournament-status ${statusClass}`}>{statusLabel}</span>
                    </div>
                    <p style={{ margin: 0, fontSize: '0.85rem', color: 'var(--text-secondary)' }}>
                        {tournament.teams.length} Teams • {stats.total} Fixtures • {stats.completed} Completed
                    </p>
                    {tournament.groundLocation && <p style={{ margin: '6px 0 0', fontSize: '0.78rem', color: 'var(--text-secondary)' }}>{tournament.groundName ? `${tournament.groundName} · ` : ''}{tournament.groundLocation}</p>}
                    {statusLabel === 'Completed' && (stats.winnerName || stats.winnerLabel) && (
                        <p style={{ margin: '6px 0 0', fontSize: '0.82rem', color: 'var(--success)', fontWeight: 700 }}>
                            Winner: {stats.winnerName || stats.winnerLabel}
                        </p>
                    )}
                </div>
                <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
                    {canManage && <Button
                        variant="secondary"
                        onClick={(e) => {
                            e.stopPropagation();
                            onDelete(tournament.id);
                        }}
                        style={{ padding: '6px', minWidth: '32px', height: '32px', borderRadius: '50%', color: 'var(--error)', background: 'transparent', border: 'none', boxShadow: 'none' }}
                        title="Delete Tournament"
                    >
                        <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M3 6h18"></path><path d="M19 6v14c0 1-1 2-2 2H7c-1 0-2-1-2-2V6"></path><path d="M8 6V4c0-1 1-2 2-2h4c1 0 2 1 2 2v2"></path></svg>
                    </Button>}
                    <div style={{ fontSize: '1.2rem', color: 'var(--primary)', opacity: 0.7 }}>→</div>
                </div>
            </div>

            <div className="progress-container">
                <div className="progress-bar" style={{ width: `${progress}%` }}></div>
            </div>
        </Card>
    );
};
