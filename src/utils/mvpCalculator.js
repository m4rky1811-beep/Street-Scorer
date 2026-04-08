/**
 * Calculates the MVP score for a player based on their batting, bowling, and fielding stats.
 * 
 * Formula:
 * strikeRate = ballsFaced > 0 ? (runsScored / ballsFaced) * 100 : 0
 * batting = (runsScored / 10) * (strikeRate / 100) * 1.5
 * 
 * oversBowled = ballsBowled / 6
 * economy = oversBowled > 0 ? runsConceded / oversBowled : 0
 * effectiveEconomy = oversBowled > 0 ? Math.max(economy, 4) : 0
 * bowling = oversBowled > 0 ? (wicketsTaken * 3) * (8 / effectiveEconomy) : 0
 * 
 * fielding = (catches * 2) + (stumpings * 3)
 * 
 * mvpScore = (batting + bowling + fielding) / 3
 * 
 * Rules:
 * - If a player didn't bat, batting = 0
 * - If a player didn't bowl, bowling = 0
 * - Never divide by zero
 * - mvpScore is rounded to 2 decimal places
 */
export const calculateMVPScore = (stats) => {
    const {
        runsScored = 0,
        ballsFaced = 0,
        wicketsTaken = 0,
        runsConceded = 0,
        ballsBowled = 0,
        catches = 0,
        stumpings = 0
    } = stats;

    // Batting Points
    let batting = 0;
    if (ballsFaced > 0) {
        const strikeRate = (runsScored / ballsFaced) * 100;
        batting = (runsScored / 10) * (strikeRate / 100) * 1.5;
    }

    // Bowling Points
    let bowling = 0;
    if (ballsBowled > 0) {
        const oversBowled = ballsBowled / 6;
        const economy = runsConceded / oversBowled;
        const effectiveEconomy = Math.max(economy, 4);
        bowling = (wicketsTaken * 3) * (8 / effectiveEconomy);
    }

    // Fielding Points
    const fielding = (catches * 2) + (stumpings * 3);

    // Final MVP Score
    const totalScore = (batting + bowling + fielding) / 3;
    return parseFloat(totalScore.toFixed(2));
};
