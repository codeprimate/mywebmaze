/**
 * MazeScore - scoring rules shared by every maze mode.
 *
 * Path lengths are counts of different cells visited, so stepping back over
 * the same cells costs nothing.
 */
const MazeScore = (() => {
    const MS_PER_CELL = 400; // Expected time to cross one cell
    // Most a path may exceed the shortest one, as a ratio, for each star count
    const STAR_LIMITS = [
        { stars: 5, ratio: 1 },
        { stars: 4, ratio: 1.1 },
        { stars: 3, ratio: 1.25 },
        { stars: 2, ratio: 1.5 },
        { stars: 1, ratio: 2 }
    ];

    /** Stars from 0 to 5, for cells visited divided by cells in the shortest path. */
    function starsFor(efficiencyRatio) {
        return STAR_LIMITS.find(limit => efficiencyRatio <= limit.ratio)?.stars ?? 0;
    }

    const goalTime = shortestPathLength => shortestPathLength * MS_PER_CELL;

    /** Milliseconds as MM:SS. */
    function formatTime(ms) {
        const totalSeconds = Math.floor(ms / 1000);
        return [Math.floor(totalSeconds / 60), totalSeconds % 60]
            .map(part => String(part).padStart(2, '0')).join(':');
    }

    return { starsFor, goalTime, formatTime };
})();

if (typeof module !== 'undefined') module.exports = MazeScore;
