/**
 * Bee - the player's marker. It flies along the paths to wherever the player is,
 * quicker when it has fallen behind, and hovers in between.
 */
const Bee = (function() {
    // Speeds are in spacings per second
    const CRUISE = 5;
    const CATCH_UP = 7;             // Added per spacing still to go
    const TURN_RATE = 14;           // Share of a turn made per second. Higher is sharper
    const LONGEST_FRAME = 0.05;     // Seconds, so that a stalled page does not make it leap
    const LOOK_BACK = 0.3;          // Spacings of trail that decide which way a resting bee faces
    const DRAWING_ANGLE = 90;       // The bee is drawn flying up, and angles start from the right

    const distance = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
    const degrees = (a, b) => Math.atan2(b.y - a.y, b.x - a.x) * 180 / Math.PI;
    /** Signed turn from one angle to another, the short way round. */
    const turn = (from, to) => (((to - from) % 360) + 540) % 360 - 180;

    /**
     * The way from the end of one trail to the end of another, staying on the
     * paths: back to where they part, then out along the new one.
     */
    function flightPath(from, to) {
        let shared = 0;
        while (shared < Math.min(from.length, to.length) && distance(from[shared], to[shared]) < 1e-6) shared++;
        return [...from.slice(Math.max(0, shared - 1)).reverse(), ...to.slice(shared)];
    }

    /**
     * @param {SVGElement} element - Holds the drawing, and is moved about
     * @param {MediaQueryList} stillness - Matches when the player prefers no motion
     */
    function create(element, stillness) {
        let spacing = 1, scale = 1;
        let trail = [];             // Where the player has been, up to the bee's destination
        let ahead = [];             // Points still to fly through
        let position = { x: 0, y: 0 }, angle = 0, frame = null, lastTime = null;

        function show() {
            element.style.transform =
                `translate(${position.x}px, ${position.y}px) rotate(${angle + DRAWING_ANGLE}deg) scale(${scale})`;
        }

        function land() {
            cancelAnimationFrame(frame);
            frame = lastTime = null;
            ahead = [];
            element.classList.remove('is-flying');
        }

        function fly(time) {
            const elapsed = lastTime === null ? 0 : Math.min(LONGEST_FRAME, (time - lastTime) / 1000);
            lastTime = time;
            const left = ahead.reduce((sum, p, i) => sum + distance(i ? ahead[i - 1] : position, p), 0) / spacing;
            let stride = (CRUISE + CATCH_UP * left) * spacing * elapsed;
            while (ahead.length && stride > 0) {
                const step = distance(position, ahead[0]);
                if (step > 0) angle += turn(angle, degrees(position, ahead[0])) * Math.min(1, TURN_RATE * elapsed);
                if (step > stride) {
                    position = {
                        x: position.x + (ahead[0].x - position.x) * stride / step,
                        y: position.y + (ahead[0].y - position.y) * stride / step
                    };
                    break;
                }
                position = ahead.shift();
                stride -= step;
            }
            show();
            if (ahead.length) frame = requestAnimationFrame(fly);
            else land();
        }

        /** Put the bee at the end of a trail at once. `size` is its scale. */
        function settle(points, maze, size) {
            land();
            ({ spacing } = maze);
            scale = size;
            trail = points;
            position = points[points.length - 1];
            const behind = points.findLast(p => distance(p, position) >= LOOK_BACK * spacing) || points[0];
            angle = degrees(behind, position);
            show();
        }

        /** Fly to the end of a new trail. */
        function follow(points) {
            const way = flightPath(trail, points);
            trail = points;
            if (stillness.matches) {
                position = points[points.length - 1];
                if (way.length > 1) angle = degrees(way[way.length - 2], position);
                show();
                return;
            }
            ahead.push(...way);
            element.classList.add('is-flying');
            if (frame === null) frame = requestAnimationFrame(fly);
        }

        return { settle, follow };
    }

    return { create, flightPath };
})();

if (typeof module !== 'undefined') module.exports = Bee;
