/**
 * HedgeFlora - decides where plants grow in an organic maze. Pure data, no drawing.
 *
 * Follows "Non-overlapping Floral Patterns" (Lingdong Huang, MIT Media Lab):
 * vines walk the cell edges, prefer gentle turns, and end in flowers.
 * https://www.media.mit.edu/projects/non-overlapping-floral-patterns/overview/
 *
 * Paths are kept clear by one measure: `floorDistance`, the gap to the nearest path.
 */
const HedgeFlora = (function() {
    const Organic = typeof module !== 'undefined' ? require('./organic-maze.js') : OrganicMaze;
    const { distance, along } = Organic;

    const FLORA_SEED_OFFSET = 7919; // Plants vary independently of the layout

    // Lengths below are fractions of the maze's `spacing`
    const HEDGE_BORDER = 0.36;      // Hedge outside the outermost cells
    const LEAF_OVERHANG = 0.05;     // How far plants may lean over a path
    const LEAF_STEP = 0.29;         // Gap between leaf stalks along a vine
    const LEAF_LENGTH = 0.46;
    const LEAF_MIN = 0.27;
    const LEAF_GIRTH = 0.4;         // Radius of a leaf's body, as a share of its length
    const LEAF_CROWDING = 0.95;     // Below 1, neighbouring leaves may overlap a little
    const FOLIAGE = [               // Layers of hedge leaves, back to front
        { step: 0.25, length: 0.36, overhang: -0.03 }, // White-edged, so kept off the rim
        { step: 0.3, length: 0.34, overhang: 0.05 }
    ];
    const FOLIAGE_MIN = 0.2;
    const FLOWER_MAX = 0.42;
    const FLOWER_MIN = 0.17;
    const TENDRIL_SIZE = 0.13;

    const MAX_TURN = Math.PI * 0.42;    // Sharper turns end the vine
    const VINE_SMOOTHING_STEPS = 5;
    const CORNER_REACHES = [0.5, 0.25, 0.1]; // Share of each side that is rounded, roundest first
    const MIN_VINE_POINTS = 3;
    const TENDRIL_CHANCE = 0.3;
    const VINE_FLOWER_CHANCE = 0.045;
    const FLOWER_KINDS = ['rose', 'rose', 'briar', 'briar', 'daisy', 'lily', 'holly'];
    const LEAF_VARIANTS = 4;

    const angleOf = (a, b) => Math.atan2(b.y - a.y, b.x - a.x);
    const turnBetween = (a, b) => Math.abs(Math.atan2(Math.sin(b - a), Math.cos(b - a)));
    const heading = angle => ({ x: Math.cos(angle), y: Math.sin(angle) });

    /**
     * Distance lookup for path floor.
     * @returns {Function} point -> { gap, toward }: px to the floor (negative
     *   inside it, capped at one spacing) and the angle to the nearest floor.
     */
    function createFloorDistance(maze) {
        const size = maze.spacing;
        const buckets = new Map();
        const add = (p, radius) => {
            const key = `${Math.floor(p.x / size)},${Math.floor(p.y / size)}`;
            if (!buckets.has(key)) buckets.set(key, []);
            buckets.get(key).push({ x: p.x, y: p.y, radius });
        };
        maze.cells.filter(c => c.isOpen).forEach(cell => {
            cell.links.forEach(link => link.track.forEach(p => add(p, maze.pathRadius)));
            if (!cell.isBend) add(cell.anchor, maze.hubRadius);
        });
        [maze.entrance, maze.exit].forEach(id => {
            const { door } = Organic.gateLink(maze, id);
            const end = Organic.gateEnd(maze, id);
            for (let t = 0; t <= 1; t += 0.1) {
                add({ x: door.x + (end.x - door.x) * t, y: door.y + (end.y - door.y) * t }, maze.pathRadius);
            }
        });

        return point => {
            let gap = size, toward = 0;
            const cx = Math.floor(point.x / size), cy = Math.floor(point.y / size);
            for (let bx = cx - 1; bx <= cx + 1; bx++) {
                for (let by = cy - 1; by <= cy + 1; by++) {
                    (buckets.get(`${bx},${by}`) || []).forEach(s => {
                        const d = distance(s, point) - s.radius;
                        if (d < gap) { gap = d; toward = angleOf(point, s); }
                    });
                }
            }
            return { gap, toward };
        };
    }

    // --- Vines --------------------------------------------------------------

    /** Split the hedge skeleton into long, gently turning walks. */
    function walkVines({ vertices, edges }, rng) {
        const ways = vertices.map(() => []);
        edges.forEach((e, i) => {
            ways[e.a].push({ to: e.b, edge: i });
            ways[e.b].push({ to: e.a, edge: i });
        });
        const used = new Set();
        const visited = new Set();
        const free = v => ways[v].filter(w => !used.has(w.edge));
        const vines = [];

        const grow = start => {
            const walk = [start];
            let angle = null;
            for (;;) {
                const here = walk[walk.length - 1];
                let best = null, bestTurn = MAX_TURN;
                free(here).forEach(way => {
                    const next = angleOf(vertices[here], vertices[way.to]);
                    const turn = angle === null ? rng() * MAX_TURN : turnBetween(angle, next);
                    if (turn < bestTurn) { best = { ...way, angle: next }; bestTurn = turn; }
                });
                if (!best) break;
                used.add(best.edge);
                walk.push(best.to);
                angle = best.angle;
                if (visited.has(best.to)) break; // Joined another vine
                visited.add(best.to);
            }
            visited.add(start);
            return walk;
        };

        // Branch from living vines first, so growth looks connected
        for (;;) {
            const open = vertices.map((_, v) => v).filter(v => free(v).length);
            if (!open.length) break;
            const branches = open.filter(v => visited.has(v));
            const pool = branches.length ? branches : open;
            const walk = grow(pool[Math.floor(rng() * pool.length)]);
            const tip = walk[walk.length - 1];
            vines.push({ points: walk.map(v => vertices[v]), isLoose: ways[tip].length === 1 });
        }
        return vines;
    }

    /**
     * Round the corners of a walk with quadratic curves. The walk itself is
     * always inside the hedge, so a corner that would cut across a path is
     * tightened towards it until it is clear.
     */
    function smooth(points, floorDistance) {
        const towards = (a, b, t) => ({ x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t });
        const curveAt = (corner, before, after, reach) => {
            const from = towards(corner, before, reach), to = towards(corner, after, reach);
            return Array.from({ length: VINE_SMOOTHING_STEPS + 1 }, (_, k) => {
                const t = k / VINE_SMOOTHING_STEPS;
                return towards(towards(from, corner, t), towards(corner, to, t), t);
            });
        };
        const result = [points[0]];
        for (let i = 1; i < points.length - 1; i++) {
            const curves = CORNER_REACHES.map(reach => curveAt(points[i], points[i - 1], points[i + 1], reach));
            const clear = curves.find(curve => curve.every(p => floorDistance(p).gap > 0));
            result.push(...(clear || [points[i]]));
        }
        return [...result, points[points.length - 1]];
    }

    /** Points at even gaps along a polyline, each with its direction. */
    function stations(points, gap) {
        const result = [];
        let carry = gap / 2;
        for (let i = 1; i < points.length; i++) {
            const length = distance(points[i - 1], points[i]);
            const angle = angleOf(points[i - 1], points[i]);
            for (; carry <= length; carry += gap) {
                result.push({ ...along(points[i - 1], heading(angle), carry), angle });
            }
            carry -= length;
        }
        return result;
    }

    // --- Placement ----------------------------------------------------------

    /** One layer of overlapping leaves, scattered over the hedge on a loose grid. */
    function scatterFoliage(maze, outline, layer, floorDistance, rng) {
        const { spacing } = maze;
        const step = layer.step * spacing;
        const [topLeft, , bottomRight] = outline;
        const leaves = [];
        for (let y = topLeft.y + step / 2; y < bottomRight.y; y += step) {
            for (let x = topLeft.x + step / 2; x < bottomRight.x; x += step) {
                const middle = { x: x + (rng() - 0.5) * step, y: y + (rng() - 0.5) * step };
                const { gap, toward } = floorDistance(middle);
                if (gap <= 0) continue;
                // Leaves at the rim lie along the path, which keeps its edge clean
                const isRim = gap < layer.length * spacing / 2;
                const angle = isRim ? toward + (rng() < 0.5 ? 1 : -1) * (1.1 + rng() * 0.5) : rng() * Math.PI * 2;
                const size = layer.length * spacing * (0.8 + rng() * 0.4);
                const reach = Math.min(size, (gap + layer.overhang * spacing) / LEAF_GIRTH);
                if (reach < FOLIAGE_MIN * spacing) continue;
                leaves.push({ ...along(middle, heading(angle), -reach / 2), angle, length: reach });
            }
        }
        // Shuffle, so overlaps do not all run the same way
        for (let i = leaves.length - 1; i > 0; i--) {
            const j = Math.floor(rng() * (i + 1));
            [leaves[i], leaves[j]] = [leaves[j], leaves[i]];
        }
        return leaves;
    }

    /**
     * @param {Object} maze - Result of OrganicMaze.generate
     * @returns {Object} { outline, foliage[layer][], vines[], leaves[], tendrils[], flowers[] }
     *   Every plant has x, y and an angle; sizes are in px
     */
    function grow(maze) {
        const rng = Organic.createRng(maze.seed + FLORA_SEED_OFFSET);
        const px = fraction => fraction * maze.spacing;
        const jitter = amount => (rng() - 0.5) * 2 * amount;
        const floorDistance = createFloorDistance(maze);
        const overhang = px(LEAF_OVERHANG);

        // Discs already filled, starting with the gates
        const taken = [maze.entrance, maze.exit]
            .map(id => ({ ...Organic.gateEnd(maze, id), radius: px(Organic.GATE_RADIUS) }));
        /** Largest radius that fits at a point, up to `limit`. */
        const roomAt = (point, limit, crowding = 1) => taken.reduce(
            (min, disc) => Math.min(min, distance(disc, point) - disc.radius * crowding),
            Math.min(limit, floorDistance(point).gap + overhang)
        );

        const flowers = [];
        const plant = (point, limit) => {
            const radius = roomAt(point, limit);
            if (radius < px(FLOWER_MIN)) return;
            const kind = FLOWER_KINDS[Math.floor(rng() * FLOWER_KINDS.length)];
            flowers.push({ x: point.x, y: point.y, radius, kind, angle: rng() * 360 });
            taken.push({ x: point.x, y: point.y, radius });
        };

        /** Add the longest leaf that fits on a stalk at `base`, if any. */
        const sprout = (base, angle) => {
            for (let length = px(LEAF_LENGTH) * (0.85 + rng() * 0.3); length >= px(LEAF_MIN); length *= 0.88) {
                const middle = along(base, heading(angle), length * 0.55);
                const radius = length * LEAF_GIRTH;
                if (roomAt(middle, radius, LEAF_CROWDING) < radius) continue;
                leaves.push({ x: base.x, y: base.y, angle, length, variant: Math.floor(rng() * LEAF_VARIANTS) });
                taken.push({ ...middle, radius });
                return true;
            }
            return false;
        };

        const vines = walkVines(maze.walls, rng)
            .filter(v => v.points.length >= MIN_VINE_POINTS || v.isLoose)
            .map(v => ({ points: smooth(v.points, floorDistance), isLoose: v.isLoose }));

        // Flowers first, largest spots first, so that leaves fill in around them
        maze.cells.filter(c => !c.isOpen).forEach(c => plant(c.center, px(FLOWER_MAX)));
        vines.filter(v => v.isLoose).forEach(v => plant(v.points[v.points.length - 1], px(FLOWER_MAX)));
        const spots = vines.map(v => stations(v.points, px(LEAF_STEP)));
        spots.flat().forEach(spot => { if (rng() < VINE_FLOWER_CHANCE) plant(spot, px(FLOWER_MAX)); });

        const leaves = [], tendrils = [];
        spots.forEach(vineSpots => vineSpots.forEach((spot, i) => {
            const side = i % 2 ? 1 : -1;
            const isGrown = sprout(spot, spot.angle + side * (1.05 + jitter(0.3)));
            const size = px(TENDRIL_SIZE);
            if (isGrown || rng() > TENDRIL_CHANCE) return;
            const angle = spot.angle + side * 0.9;
            const middle = along(spot, heading(angle), size);
            if (roomAt(middle, size) < size) return;
            tendrils.push({ x: spot.x, y: spot.y, angle, size, side });
            taken.push({ ...middle, radius: size });
        }));

        const outline = Organic.outlinePoints(maze, px(HEDGE_BORDER));
        const foliage = FOLIAGE.map(layer => scatterFoliage(maze, outline, layer, floorDistance, rng));
        return { outline, foliage, vines, leaves, tendrils, flowers };
    }

    return { grow, createFloorDistance };
})();

if (typeof module !== 'undefined') module.exports = HedgeFlora;
