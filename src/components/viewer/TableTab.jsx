import React from 'react';
import { calculatePointsTable } from '../../utils/tournamentUtils';

export const TableTab = ({ matches, tournament }) => {
    const isGroupFormat = tournament.format === 'GROUPS_KNOCKOUT';

    const getStandingsForTeams = (teamList) => {
        const stageFilter = isGroupFormat ? 'GROUP_STAGE' : 'LEAGUE';
        const relevantMatches = matches.filter(m => {
            const teamAId = m.teamA?.id || m.teamA?.[0]?.id;
            return m.stage === stageFilter && teamList.some(t => t.id === teamAId);
        });
        return calculatePointsTable(relevantMatches, teamList);
    };

    const groupStandings = isGroupFormat
        ? tournament.groups.reduce((acc, group) => {
            acc[group.name] = getStandingsForTeams(group.teams);
            return acc;
        }, {})
        : { 'Standings': getStandingsForTeams(tournament.teams) };

    const renderTable = (data) => (
        <div className="viewer-card" style={{ padding: 0, overflow: 'hidden' }}>
            <table className="neo-table">
                <thead>
                    <tr>
                        <th>#</th>
                        <th>Team</th>
                        <th style={{ textAlign: 'center' }}>P</th>
                        <th style={{ textAlign: 'center' }}>W</th>
                        <th style={{ textAlign: 'center' }}>L</th>
                        <th style={{ textAlign: 'center' }}>NRR</th>
                        <th style={{ textAlign: 'center' }}>Pts</th>
                    </tr>
                </thead>
                <tbody>
                    {data.map((row, idx) => (
                        <tr key={row.id} className={idx < 2 ? 'table-row-highlight' : ''}>
                            <td style={{ color: idx < 2 ? 'var(--viewer-neon-teal)' : 'var(--viewer-text-muted)', fontWeight: '800', paddingLeft: '16px' }}>#{idx + 1}</td>
                            <td style={{ fontWeight: '700' }}>{row.name}</td>
                            <td style={{ textAlign: 'center' }}>{row.played}</td>
                            <td style={{ textAlign: 'center' }}>{row.won}</td>
                            <td style={{ textAlign: 'center' }}>{row.lost}</td>
                            <td style={{ textAlign: 'center', color: row.nrr >= 0 ? 'var(--viewer-neon-teal)' : '#ef4444' }}>{row.nrr.toFixed(2)}</td>
                            <td style={{ textAlign: 'center', fontWeight: '800', color: 'var(--viewer-neon-teal)', paddingRight: '16px' }}>{row.points}</td>
                        </tr>
                    ))}
                </tbody>
            </table>
        </div>
    );

    return (
        <div className="animate-in">
            <h3 style={{ textTransform: 'uppercase', fontSize: '1rem', letterSpacing: '2px', marginBottom: '16px', color: 'var(--viewer-neon-teal)' }}>Tournament Standings</h3>
            {Object.entries(groupStandings).map(([title, data]) => (
                <div key={title} style={{ marginBottom: '24px' }}>
                    {isGroupFormat && <div style={{ fontSize: '0.8rem', fontWeight: '700', marginBottom: '8px', color: 'var(--viewer-text-muted)', letterSpacing: '1px' }}>{title.toUpperCase()}</div>}
                    {renderTable(data)}
                </div>
            ))}
        </div>
    );
};
