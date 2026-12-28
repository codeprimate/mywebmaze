/**
 * RunTracker - times one attempt at a maze and prints its result.
 * Expects the markup of organic.html. Depends on MazeScore.
 */
const RunTracker = (() => {
    const TICK_MS = 1000;
    const FLOWER_DELAY_MS = 170;

    function create() {
        const byId = id => document.getElementById(id);
        const run = byId('run'), timer = byId('run-timer');
        const flowers = [...document.querySelectorAll('.award')];
        let startedAt = null, ticking = null, delays = [];

        function stopClocks() {
            clearInterval(ticking);
            delays.forEach(clearTimeout);
            delays = [];
        }

        const showTime = () => { timer.textContent = MazeScore.formatTime(Date.now() - startedAt); };

        function reset() {
            stopClocks();
            startedAt = null;
            timer.textContent = MazeScore.formatTime(0);
            flowers.forEach(flower => flower.classList.remove('is-open'));
            run.classList.remove('is-finished', 'is-unrated');
        }

        /** Start the clock. Does nothing while it is already running. */
        function start() {
            if (startedAt !== null) return;
            startedAt = Date.now();
            ticking = setInterval(showTime, TICK_MS);
        }

        /**
         * Stop the clock and show the results.
         * @param {number} visited - Different cells visited
         * @param {number} shortest - Cells in the shortest path
         * @param {boolean} isRated - Whether this run may earn flowers
         * @returns {number} flowers earned, from 0 to 5
         */
        function finish(visited, shortest, isRated) {
            showTime();
            stopClocks();
            const earned = isRated ? MazeScore.starsFor(visited / shortest) : 0;
            byId('run-goal').textContent = MazeScore.formatTime(MazeScore.goalTime(shortest));
            byId('run-path').textContent = visited;
            byId('run-best').textContent = shortest;
            delays = flowers.slice(0, earned).map((flower, i) =>
                setTimeout(() => flower.classList.add('is-open'), i * FLOWER_DELAY_MS));
            run.classList.add('is-finished');
            run.classList.toggle('is-unrated', !isRated);
            return earned;
        }

        return { reset, start, finish };
    }

    return { create };
})();
