/**
 * RunTracker - times one attempt at a maze and shows its star rating.
 * Expects the tracker markup of organic.html. Depends on MazeScore.
 */
const RunTracker = (() => {
    const TICK_MS = 1000;
    const STAR_DELAY_MS = 150;

    function create(readyMessage) {
        const byId = id => document.getElementById(id);
        const tracker = byId('maze-activity-tracker'), status = byId('maze-status'), timer = byId('maze-timer');
        const stars = [...document.querySelectorAll('.star')];
        let startedAt = null, ticking = null, starDelays = [];

        function stopClocks() {
            clearInterval(ticking);
            starDelays.forEach(clearTimeout);
            starDelays = [];
        }

        const showTime = () => { timer.textContent = MazeScore.formatTime(Date.now() - startedAt); };

        function reset() {
            stopClocks();
            startedAt = null;
            timer.textContent = MazeScore.formatTime(0);
            status.textContent = readyMessage;
            stars.forEach(star => star.classList.remove('filled'));
            tracker.classList.remove('completed');
        }

        /** Start the clock. Does nothing while it is already running. */
        function start() {
            if (startedAt !== null) return;
            startedAt = Date.now();
            status.textContent = 'Solving...';
            ticking = setInterval(showTime, TICK_MS);
        }

        /**
         * Stop the clock and show the results.
         * @param {number} visited - Different cells visited
         * @param {number} shortest - Cells in the shortest path
         * @param {boolean} isRated - Whether this run may earn stars
         * @returns {number} stars earned, from 0 to 5
         */
        function finish(visited, shortest, isRated) {
            const elapsed = Date.now() - startedAt;
            stopClocks();
            const earned = isRated ? MazeScore.starsFor(visited / shortest) : 0;
            byId('run-goal-time').textContent = `(Goal: ${MazeScore.formatTime(MazeScore.goalTime(shortest))})`;
            byId('run-time').textContent = MazeScore.formatTime(elapsed);
            byId('run-best-path').textContent = `(Perfect: ${shortest})`;
            byId('run-path').textContent = visited;
            starDelays = stars.slice(0, earned).map((star, i) =>
                setTimeout(() => star.classList.add('filled'), i * STAR_DELAY_MS));
            tracker.classList.add('completed');
            return earned;
        }

        return { reset, start, finish };
    }

    return { create };
})();
