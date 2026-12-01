import { calculateMatchAward, calculateTournamentLeaderboards } from './tournamentUtils';

export const calculatePlayerAchievements = (playerId, matches = [], tournaments = [], players = []) => {
    const completed = matches.filter(match => match?.status === 'COMPLETED');
    const batting = [];
    const bowling = [];
    const battingByMatch = new Map();
    const bowlingByMatch = new Map();
    const fieldingByMatch = new Map();
    const allBattingScores = [];
    const allBowlingFigures = [];
    const allFieldingCounts = new Map();

    completed.forEach(match => {
        (match.innings || []).forEach(innings => {
            const bat = (innings.battingStats || []).find(stat => stat.id === playerId);
            if (bat && (bat.balls > 0 || bat.runs > 0 || bat.dismissed)) {
                batting.push({ ...bat, matchId: match.id });
                battingByMatch.set(match.id, (battingByMatch.get(match.id) || 0) + (Number(bat.runs) || 0));
            }
            const bowl = (innings.bowlingStats || []).find(stat => stat.id === playerId);
            if (bowl && ((bowl.totalBalls || 0) > 0 || (bowl.overs || 0) > 0)) {
                bowling.push({ ...bowl, matchId: match.id });
                const current = bowlingByMatch.get(match.id) || { wickets: 0, runs: 0, balls: 0 };
                current.wickets += Number(bowl.wickets) || 0;
                current.runs += Number(bowl.runs) || 0;
                current.balls += Number(bowl.totalBalls) || Math.round((Number(bowl.overs) || 0) * 6);
                bowlingByMatch.set(match.id, current);
            }
            (innings.balls || []).forEach(ball => {
                const wicketType = String(ball.wicketType || '').toUpperCase();
                const fielders = [];
                if (ball.fielderId && wicketType === 'CAUGHT') fielders.push({ id: ball.fielderId, type: 'catches' });
                if (ball.fielderId && wicketType === 'STUMPED') fielders.push({ id: ball.fielderId, type: 'stumpings' });
                if (ball.fielderId && wicketType === 'RUN_OUT') fielders.push({ id: ball.fielderId, type: 'runOuts' });
                if (ball.assistId && wicketType === 'RUN_OUT') fielders.push({ id: ball.assistId, type: 'runOuts' });
                fielders.forEach(fielder => {
                    const counts = allFieldingCounts.get(fielder.id) || { catches: 0, runOuts: 0, stumpings: 0 };
                    counts[fielder.type] += 1;
                    allFieldingCounts.set(fielder.id, counts);
                    const byMatch = fieldingByMatch.get(fielder.id) || new Map();
                    byMatch.set(match.id, (byMatch.get(match.id) || 0) + (fielder.type === 'catches' ? 1 : 0));
                    fieldingByMatch.set(fielder.id, byMatch);
                });
            });
        });
    });

    completed.forEach(match => {
        const batTotal = new Map();
        const bowlFigures = new Map();
        (match.innings || []).forEach(innings => {
            (innings.battingStats || []).forEach(stat => {
                batTotal.set(stat.id, (batTotal.get(stat.id) || 0) + (Number(stat.runs) || 0));
            });
            (innings.bowlingStats || []).forEach(stat => {
                const figures = bowlFigures.get(stat.id) || { wickets: 0, runs: 0, balls: 0 };
                figures.wickets += Number(stat.wickets) || 0;
                figures.runs += Number(stat.runs) || 0;
                figures.balls += Number(stat.totalBalls) || Math.round((Number(stat.overs) || 0) * 6);
                bowlFigures.set(stat.id, figures);
            });
        });
        batTotal.forEach((runs, id) => allBattingScores.push({ id, runs, matchId: match.id }));
        bowlFigures.forEach((figures, id) => allBowlingFigures.push({ id, ...figures, matchId: match.id }));
    });

    const topScore = Math.max(0, ...batting.map(stat => Number(stat.runs) || 0));
    const totalSixes = batting.reduce((sum, stat) => sum + (Number(stat.sixes) || 0), 0);
    const totalFours = batting.reduce((sum, stat) => sum + (Number(stat.fours) || 0), 0);
    const allPlayerSixes = new Map();
    const allPlayerFours = new Map();
    completed.forEach(match => (match.innings || []).forEach(innings => (innings.battingStats || []).forEach(stat => {
        allPlayerSixes.set(stat.id, (allPlayerSixes.get(stat.id) || 0) + (Number(stat.sixes) || 0));
        allPlayerFours.set(stat.id, (allPlayerFours.get(stat.id) || 0) + (Number(stat.fours) || 0));
    })));
    const totalRuns = batting.reduce((sum, stat) => sum + (Number(stat.runs) || 0), 0);
    const ballsBowled = bowling.reduce((sum, stat) => sum + (Number(stat.totalBalls) || Math.round((Number(stat.overs) || 0) * 6)), 0);
    const runsConceded = bowling.reduce((sum, stat) => sum + (Number(stat.runs) || 0), 0);
    const wicketsInMatch = [...bowlingByMatch.values()].map(figures => figures.wickets);
    const bestBowling = [...bowlingByMatch.values()].sort((a, b) => b.wickets - a.wickets || a.runs - b.runs)[0] || { wickets: 0, runs: 0, balls: 0 };
    const leadsRunsInAMatch = [...battingByMatch].some(([matchId, runs]) => runs > 0 && runs >= Math.max(0, ...allBattingScores.filter(item => item.matchId === matchId).map(item => item.runs)));
    const leadsWicketsInAMatch = [...bowlingByMatch].some(([matchId, figures]) => figures.wickets > 0 && figures.wickets >= Math.max(0, ...allBowlingFigures.filter(item => item.matchId === matchId).map(item => item.wickets)));
    const economy = ballsBowled ? runsConceded * 6 / ballsBowled : Infinity;
    const battingAverage = batting.length ? totalRuns / batting.length : 0;
    const bowlingEconomyByPlayer = new Map();
    const bowlingStrikeByPlayer = new Map();
    const bowlingAppearancesByPlayer = new Map();
    allBowlingFigures.forEach(item => {
        if (item.balls >= 12) {
            const econ = item.runs * 6 / item.balls;
            bowlingEconomyByPlayer.set(item.id, Math.min(bowlingEconomyByPlayer.get(item.id) ?? Infinity, econ));
        }
        if (item.wickets > 0) bowlingStrikeByPlayer.set(item.id, Math.min(bowlingStrikeByPlayer.get(item.id) ?? Infinity, item.balls / item.wickets));
        if (item.balls > 0) bowlingAppearancesByPlayer.set(item.id, (bowlingAppearancesByPlayer.get(item.id) || 0) + 1);
    });

    const achievement = (id, title, icon, description, unlocked, result = '') => ({ id, title, icon, description, unlocked: Boolean(unlocked), result });
    const batter = [
        achievement('half-century', 'Half Century', '🏏', 'Score 50 or more in an innings.', topScore >= 50, topScore >= 50 ? `Highest innings: ${topScore} runs` : ''),
        achievement('century', 'Century', '🏆', 'Score 100 or more in an innings.', topScore >= 100, topScore >= 100 ? `Highest innings: ${topScore} runs` : ''),
        achievement('double-century', 'Double Century', '🔥', 'Score 200 or more in an innings.', topScore >= 200, topScore >= 200 ? `Highest innings: ${topScore} runs` : ''),
        achievement('most-runs-match', 'Most Runs in a Match', '💯', 'Be the leading run scorer in a completed match.', leadsRunsInAMatch),
        achievement('fastest-fifty', 'Fastest Fifty', '⚡', 'Score 50 runs in the fewest balls among 50+ innings.', batting.some(stat => stat.runs >= 50 && stat.balls > 0) && batting.some(stat => stat.runs >= 50 && stat.balls === Math.min(...completed.flatMap(match => (match.innings || []).flatMap(inn => inn.battingStats || [])).filter(stat => stat.runs >= 50 && stat.balls > 0).map(stat => stat.balls)))),
        achievement('fastest-century', 'Fastest Century', '🚀', 'Score 100 runs in the fewest balls among 100+ innings.', batting.some(stat => stat.runs >= 100 && stat.balls > 0) && batting.some(stat => stat.runs >= 100 && stat.balls === Math.min(...completed.flatMap(match => (match.innings || []).flatMap(inn => inn.battingStats || [])).filter(stat => stat.runs >= 100 && stat.balls > 0).map(stat => stat.balls)))),
        achievement('most-sixes', 'Most Sixes', '🎯', 'Lead all registered players in total sixes.', totalSixes > 0 && totalSixes >= Math.max(0, ...allPlayerSixes.values()), `${totalSixes} sixes`),
        achievement('most-fours', 'Most Fours', '💥', 'Lead all registered players in total fours.', totalFours > 0 && totalFours >= Math.max(0, ...allPlayerFours.values()), `${totalFours} fours`),
        achievement('highest-score', 'Highest Individual Score', '🥇', 'Hold the highest individual innings score in completed matches.', topScore > 0 && topScore >= Math.max(0, ...allBattingScores.map(item => item.runs)), `${topScore} runs`),
        achievement('consistent-batter', 'Consistent Batter', '⭐', 'Play at least 5 batting innings with an average of 30 or more.', batting.length >= 5 && battingAverage >= 30, batting.length >= 5 ? `Average: ${battingAverage.toFixed(1)}` : `${batting.length}/5 innings`)
    ];

    const playerBestWickets = Math.max(0, ...wicketsInMatch);
    const bestBowlingLeaderboard = allBowlingFigures.reduce((best, item) => !best || item.wickets > best.wickets || (item.wickets === best.wickets && item.runs < best.runs) ? item : best, null);
    const bestEconomy = bowlingEconomyByPlayer.get(playerId) ?? Infinity;
    const bestStrike = bowlingStrikeByPlayer.get(playerId) ?? Infinity;
    const bowlingAverageEconomy = ballsBowled ? economy : Infinity;
    const bowlingApperances = bowling.filter(stat => (stat.totalBalls || 0) > 0 || (stat.overs || 0) > 0).length;
    const bowler = [
        achievement('three-wicket-haul', '3-Wicket Haul', '🎳', 'Take 3 or more wickets in a match.', playerBestWickets >= 3, bestBowling.wickets ? `${bestBowling.wickets}/${bestBowling.runs}` : ''),
        achievement('four-wicket-haul', '4-Wicket Haul', '🏆', 'Take 4 or more wickets in a match.', playerBestWickets >= 4, bestBowling.wickets ? `${bestBowling.wickets}/${bestBowling.runs}` : ''),
        achievement('five-wicket-haul', '5-Wicket Haul', '🔥', 'Take 5 or more wickets in a match.', playerBestWickets >= 5, bestBowling.wickets ? `${bestBowling.wickets}/${bestBowling.runs}` : ''),
        achievement('hat-trick', 'Hat-Trick', '💎', 'Take wickets on 3 consecutive recorded deliveries.', completed.some(match => (match.innings || []).some(innings => {
            let streak = 0;
            return (innings.balls || []).some(ball => {
                if (ball.bowlerId !== playerId) { streak = 0; return false; }
                const creditedWicket = ball.isWicket && String(ball.wicketType || '').toUpperCase() !== 'RUN_OUT';
                streak = creditedWicket ? streak + 1 : 0;
                return streak >= 3;
            });
        }))),
        achievement('most-wickets-match', 'Most Wickets in a Match', '⚡', 'Lead all bowlers in wickets in a completed match.', leadsWicketsInAMatch),
        achievement('best-bowling', 'Best Bowling Figures', '🎯', 'Hold the best wickets/runs figures in a completed match.', bestBowling.wickets > 0 && bestBowlingLeaderboard?.id === playerId, bestBowling.wickets ? `${bestBowling.wickets}/${bestBowling.runs}` : ''),
        achievement('best-economy', 'Best Economy Rate', '🛡️', 'Record the lowest economy rate (minimum 2 overs).', Number.isFinite(bestEconomy) && bestEconomy <= Math.min(...[...bowlingEconomyByPlayer.values()]), Number.isFinite(bestEconomy) ? `${bestEconomy.toFixed(2)} runs/over` : ''),
        achievement('best-bowling-strike', 'Best Bowling Strike Rate', '🚀', 'Record the fewest balls per wicket.', Number.isFinite(bestStrike) && bestStrike <= Math.min(...[...bowlingStrikeByPlayer.values()]), Number.isFinite(bestStrike) ? `${bestStrike.toFixed(1)} balls/wicket` : ''),
        achievement('consistent-bowler', 'Consistent Bowler', '👑', 'Bowl in 5 or more matches with an economy rate below 8.', bowlingApperances >= 5 && bowlingAverageEconomy < 8, Number.isFinite(bowlingAverageEconomy) ? `Economy: ${bowlingAverageEconomy.toFixed(2)}` : `${bowlingApperances}/5 matches`)
    ];

    const fieldStats = allFieldingCounts.get(playerId) || { catches: 0, runOuts: 0, stumpings: 0 };
    const maxFieldCount = key => Math.max(0, ...[...allFieldingCounts.values()].map(value => value[key]));
    const maxFieldingEvents = Math.max(0, ...[...allFieldingCounts.values()].map(value => value.catches + value.runOuts + value.stumpings));
    const totalFielding = fieldStats.catches + fieldStats.runOuts + fieldStats.stumpings;
    const fielder = [
        achievement('most-catches', 'Most Catches', '🧤', 'Lead all registered players in catches.', fieldStats.catches > 0 && fieldStats.catches >= maxFieldCount('catches'), `${fieldStats.catches} catches`),
        achievement('most-run-outs', 'Most Run Outs', '⚡', 'Lead all registered players in run outs (including assists).', fieldStats.runOuts > 0 && fieldStats.runOuts >= maxFieldCount('runOuts'), `${fieldStats.runOuts} run outs`),
        achievement('most-stumpings', 'Most Stumpings', '🎯', 'Lead all registered players in stumpings.', fieldStats.stumpings > 0 && fieldStats.stumpings >= maxFieldCount('stumpings'), `${fieldStats.stumpings} stumpings`),
        achievement('best-fielder', 'Best Fielder', '🛡️', 'Lead all registered players in recorded fielding dismissals.', totalFielding > 0 && totalFielding >= maxFieldingEvents, `${totalFielding} fielding dismissals`),
        achievement('multiple-catches', 'Multiple Catches in a Match', '🔥', 'Take 2 or more catches in one match.', [...(fieldingByMatch.get(playerId)?.values() || [])].some(value => value >= 2))
    ];

    const matchAwards = completed.filter(match => calculateMatchAward(match)?.id === playerId);
    const tourAchievements = [];
    tournaments.forEach(tournament => {
        const tournamentMatches = completed.filter(match => match.tournamentId === tournament.id);
        if (!tournamentMatches.length) return;
        const teams = tournament.teams || [];
        const playerMap = Object.fromEntries(players.map(player => [player.id, player]));
        const boards = calculateTournamentLeaderboards(tournamentMatches, teams, playerMap);
        const final = tournamentMatches.find(match => match.stage === 'FINAL');
        const winningTeam = final && final.winnerId && final.winnerId !== 'TIE' && final.winnerId !== 'NO_RESULT' ? teams.find(team => team.id === final.winnerId) : null;
        const isWinner = winningTeam && (winningTeam.players || []).some(ref => (typeof ref === 'string' ? ref : ref?.id) === playerId);
        const tournamentRanked = rows => rows.findIndex(row => row.id === playerId) === 0;
        const playerOfSeries = boards.mvp?.[0]?.id === playerId;
        tourAchievements.push({ tournament: tournament.name || 'Tournament', winner: Boolean(isWinner), series: Boolean(playerOfSeries), batter: tournamentRanked(boards.topScorers), bowler: tournamentRanked(boards.topWicketTakers), mvp: playerOfSeries, scorer: tournamentRanked(boards.topScorers), wicketTaker: tournamentRanked(boards.topWicketTakers), ranked: [boards.topScorers, boards.topWicketTakers, boards.mvp].some(tournamentRanked) });
    });
    const seriesCount = tourAchievements.filter(item => item.series).length;
    const tourWinnerCount = tourAchievements.filter(item => item.winner).length;
    const topBatterCount = tourAchievements.filter(item => item.batter).length;
    const topBowlerCount = tourAchievements.filter(item => item.bowler).length;
    const mvpCount = tourAchievements.filter(item => item.mvp).length;
    const topRunCount = tourAchievements.filter(item => item.scorer).length;
    const topWicketCount = tourAchievements.filter(item => item.wicketTaker).length;
    const rankCount = tourAchievements.filter(item => item.ranked).length;
    const tournamentAwards = [
        achievement('player-of-match', 'Player of the Match', '🏅', 'Win Player of the Match in a completed match.', matchAwards.length > 0, matchAwards.length ? `${matchAwards.length} award${matchAwards.length === 1 ? '' : 's'}` : ''),
        achievement('player-of-series', 'Player of the Series', '👑', 'Top MVP in a completed tournament.', seriesCount > 0, seriesCount ? `${seriesCount} tournament${seriesCount === 1 ? '' : 's'}` : ''),
        achievement('tournament-winner', 'Tournament Winner', '🏆', 'Be part of a tournament winning team.', tourWinnerCount > 0, tourWinnerCount ? `${tourWinnerCount} tournament${tourWinnerCount === 1 ? '' : 's'}` : ''),
        achievement('best-tournament-batter', 'Best Batter of the Tournament', '🥇', 'Finish as the tournament top run scorer.', topBatterCount > 0, topBatterCount ? `${topBatterCount} tournament${topBatterCount === 1 ? '' : 's'}` : ''),
        achievement('best-tournament-bowler', 'Best Bowler of the Tournament', '🎳', 'Finish as the tournament top wicket taker.', topBowlerCount > 0, topBowlerCount ? `${topBowlerCount} tournament${topBowlerCount === 1 ? '' : 's'}` : ''),
        achievement('tournament-mvp', 'Most Valuable Player (MVP)', '⭐', 'Finish as the tournament MVP.', mvpCount > 0, mvpCount ? `${mvpCount} tournament${mvpCount === 1 ? '' : 's'}` : ''),
        achievement('top-run-scorer', 'Top Run Scorer', '📊', 'Lead a tournament in runs.', topRunCount > 0, topRunCount ? `${topRunCount} tournament${topRunCount === 1 ? '' : 's'}` : ''),
        achievement('top-wicket-taker', 'Top Wicket Taker', '🔥', 'Lead a tournament in wickets.', topWicketCount > 0, topWicketCount ? `${topWicketCount} tournament${topWicketCount === 1 ? '' : 's'}` : ''),
        achievement('leaderboard-rank', 'Tournament Leaderboard Rank', '🥇', 'Finish #1 in a tournament leaderboard.', rankCount > 0, rankCount ? `Ranked #1 in ${rankCount} tournament${rankCount === 1 ? '' : 's'}` : '')
    ];

    return [
        { name: 'Batting Achievements', icon: '🏏', achievements: batter },
        { name: 'Bowling Achievements', icon: '🎳', achievements: bowler },
        { name: 'Fielding Achievements', icon: '🧤', achievements: fielder },
        { name: 'Match & Tournament Achievements', icon: '🏆', achievements: tournamentAwards }
    ];
};
