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
    const BORDER_CENTRE = 0.22;     // From the outermost cells to the middle of the border
    const BORDER_CORNER = 0.5;
    const BORDER_LEAF_BASE = 0.1;   // Border leaves sprout from its sides, not its middle
    const CORNER_ROSE = 0.36;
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
    const CORNER_STEPS = 8;
    const RIM_TOLERANCE = 0.01; // px
    const CORNER_REACHES = [0.5, 0.25, 0.1]; // Share of each side that is rounded, roundest first
    const TENDRIL_CHANCE = 0.3;
    const VINE_FLOWER_CHANCE = 0.045;
    const FLOWER_KINDS = ['rose', 'rose', 'briar', 'briar', 'daisy', 'lily', 'holly'];
    const LEAF_VARIANTS = 4;
    // Leaves lying across the vines. They bunch and thin out along the way, so some of the winding shows
    const OVERLAY = { step: 0.11, bunching: 1.9, min: 0.17 };
    const VINE_COVER = { cover: 0.7, scatter: 0.05 };   // `scatter` is how far leaves start from the middle
    const BORDER_COVER = { cover: 1.1, scatter: 0.2 };  // Wider, so it takes more
    const OVERLAY_KINDS = [             // `length` is shortest and longest, `share` is how common
        { kind: 'ivy', length: [0.26, 0.42], share: 0.38 },
        { kind: 'oval', length: [0.18, 0.32], share: 0.27 },
        { kind: 'heart', length: [0.2, 0.32], share: 0.2 },
        { kind: 'sprig', length: [0.3, 0.42], share: 0.15 }
    ];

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

    /**
     * Discs in a grid. `near` finds all that could limit a plant: a plant and a
     * disc are each under half a spacing wide, so only adjoining squares matter.
     */
    function createDiscs(size) {
        const squares = new Map();
        const key = (x, y) => `${x},${y}`;
        const squareOf = p => [Math.floor(p.x / size), Math.floor(p.y / size)];
        return {
            add(disc) {
                const id = key(...squareOf(disc));
                if (!squares.has(id)) squares.set(id, []);
                squares.get(id).push(disc);
            },
            near(point) {
                const [x, y] = squareOf(point);
                return [-1, 0, 1].flatMap(dx => [-1, 0, 1].flatMap(dy => squares.get(key(x + dx, y + dy)) || []));
            }
        };
    }

    // --- Vines --------------------------------------------------------------

    /**
     * Split the hedge skeleton into long, gently turning walks. The border
     * already fills the outer edge, so vines set out from it and never run along it.
     */
    function walkVines({ vertices, edges }, sidesOf, rng) {
        const sides = vertices.map(sidesOf);
        const isRim = v => sides[v].some(Boolean);
        const inner = edges.filter(e => !sides[e.a].some((side, i) => side && sides[e.b][i]));
        const ways = vertices.map(() => []);
        inner.forEach((e, i) => {
            ways[e.a].push({ to: e.b, edge: i });
            ways[e.b].push({ to: e.a, edge: i });
        });
        const used = new Set();
        const visited = new Set(vertices.map((_, v) => v).filter(isRim));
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
            vines.push({ points: walk.map(v => vertices[v]), isLoose: ways[tip].length === 1 && !isRim(tip) });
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

    /** Centre line of the border: a closed loop with round corners, and a rose on each corner that is clear of the gates. */
    function borderLoop(maze, gates) {
        const { spacing } = maze;
        const outline = Organic.outlinePoints(maze, BORDER_CENTRE * spacing);
        const radius = BORDER_CORNER * spacing;
        const arcs = outline.map((corner, i) => {
            const out = angleOf(corner, outline[(i + 1) % outline.length]);
            const middle = along(along(corner, heading(out), radius), heading(out + Math.PI / 2), radius);
            return Array.from({ length: CORNER_STEPS + 1 }, (_, k) =>
                along(middle, heading(out - Math.PI + k / CORNER_STEPS * Math.PI / 2), radius));
        });
        const corners = arcs.map(arc => ({ ...arc[CORNER_STEPS / 2], radius: CORNER_ROSE * spacing }))
            .filter(rose => gates.every(gate => distance(gate, rose) >= gate.radius + rose.radius));
        // Start under a rose, which hides the join of the plait
        const loop = arcs.flat();
        const start = loop.findIndex(p => distance(p, corners[0]) < RIM_TOLERANCE);
        return { border: [...loop.slice(start), ...loop.slice(0, start + 1)], corners };
    }

    /** Which sides of the maze's outer edge a point lies on. */
    function rimSides(maze) {
        const [topLeft, , bottomRight] = Organic.outlinePoints(maze);
        const near = (a, b) => Math.abs(a - b) < RIM_TOLERANCE;
        return p => [
            near(p.x, topLeft.x) && { x: -1, y: 0 }, near(p.x, bottomRight.x) && { x: 1, y: 0 },
            near(p.y, topLeft.y) && { x: 0, y: -1 }, near(p.y, bottomRight.y) && { x: 0, y: 1 }
        ];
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
     * A loose cover of mixed leaves along a vine. Leaves may overlap each other,
     * but keep off the paths.
     */
    function scatterOverlay(points, { cover, scatter }, maze, floorDistance, rng) {
        const { spacing } = maze;
        const phase = rng() * Math.PI * 2;
        const pick = () => {
            let ticket = rng();
            return OVERLAY_KINDS.find(k => (ticket -= k.share) < 0) || OVERLAY_KINDS[0];
        };
        return stations(points, OVERLAY.step * spacing).flatMap((spot, i) => {
            const wave = Math.sin(phase + i * OVERLAY.step / OVERLAY.bunching * Math.PI * 2);
            if (rng() > cover * (0.5 + 0.5 * wave)) return [];
            const { kind, length: [shortest, longest] } = pick();
            const angle = spot.angle + (rng() < 0.5 ? 1 : -1) * (0.15 + rng() * 2);
            const base = along(spot, heading(spot.angle + Math.PI / 2), (rng() - 0.5) * 2 * scatter * spacing);
            for (let length = (shortest + rng() * (longest - shortest)) * spacing; length >= OVERLAY.min * spacing; length *= 0.85) {
                const middle = along(base, heading(angle), length * 0.5);
                const tip = along(base, heading(angle), length);
                const room = Math.min(floorDistance(middle).gap, floorDistance(tip).gap + length * LEAF_GIRTH * 0.8) + LEAF_OVERHANG * spacing;
                const isOnSheet = Math.min(tip.x, tip.y, maze.width - tip.x, maze.height - tip.y) > 0;
                if (room >= length * LEAF_GIRTH && isOnSheet) return [{ ...base, angle, length, kind }];
            }
            return [];
        });
    }

    /**
     * @param {Object} maze - Result of OrganicMaze.generate
     * @returns {Object} { border[], corners[], foliage[layer][], vines[], leaves[], overlays[], tendrils[], flowers[] }
     *   Every plant has x, y and an angle; sizes are in px
     */
    function grow(maze) {
        const rng = Organic.createRng(maze.seed + FLORA_SEED_OFFSET);
        const px = fraction => fraction * maze.spacing;
        const jitter = amount => (rng() - 0.5) * 2 * amount;
        const floorDistance = createFloorDistance(maze);
        const overhang = px(LEAF_OVERHANG);

        const outline = Organic.outlinePoints(maze, px(HEDGE_BORDER));
        const gates = [maze.entrance, maze.exit]
            .map(id => ({ ...Organic.gateEnd(maze, id), radius: px(Organic.GATE_RADIUS) }));
        const { border, corners } = borderLoop(maze, gates);
        const sidesOf = rimSides(maze);
        // Discs already filled, starting with the gates and corner roses
        const taken = createDiscs(maze.spacing);
        [...gates, ...corners].forEach(taken.add);
        const toSheetEdge = p => Math.min(p.x, p.y, maze.width - p.x, maze.height - p.y);
        /** Largest radius that fits at a point, up to `limit`. */
        const roomAt = (point, limit, crowding = 1) => taken.near(point).reduce(
            (min, disc) => Math.min(min, distance(disc, point) - disc.radius * crowding),
            Math.min(limit, floorDistance(point).gap + overhang, toSheetEdge(point))
        );

        const flowers = [];
        const plant = (point, limit) => {
            const radius = roomAt(point, limit);
            if (radius < px(FLOWER_MIN)) return;
            const kind = FLOWER_KINDS[Math.floor(rng() * FLOWER_KINDS.length)];
            flowers.push({ x: point.x, y: point.y, radius, kind, angle: rng() * 360 });
            taken.add({ x: point.x, y: point.y, radius });
        };

        /** Add the longest leaf that fits on a stalk at `base`, if any. */
        const sprout = (base, angle) => {
            for (let length = px(LEAF_LENGTH) * (0.85 + rng() * 0.3); length >= px(LEAF_MIN); length *= 0.88) {
                const middle = along(base, heading(angle), length * 0.55);
                const radius = length * LEAF_GIRTH;
                if (roomAt(middle, radius, LEAF_CROWDING) < radius) continue;
                leaves.push({ x: base.x, y: base.y, angle, length, variant: Math.floor(rng() * LEAF_VARIANTS) });
                taken.add({ ...middle, radius });
                return true;
            }
            return false;
        };

        // Every wall gets a vine, however short: a bare wall would look like a way through
        /** Points that carry a vine from the outer edge to the middle of the border. */
        const root = p => {
            const side = sidesOf(p).find(Boolean);
            return side ? [along(p, side, px(BORDER_CENTRE))] : [];
        };
        const vines = walkVines(maze.walls, sidesOf, rng).map(({ points, isLoose }) => ({
            points: [...root(points[0]), ...smooth(points, floorDistance), ...root(points[points.length - 1])],
            isLoose
        }));

        // Flowers first, largest spots first, so that leaves fill in around them
        maze.cells.filter(c => !c.isOpen).forEach(c => plant(c.center, px(FLOWER_MAX)));
        vines.filter(v => v.isLoose).forEach(v => plant(v.points[v.points.length - 1], px(FLOWER_MAX)));
        const spots = vines.map(v => stations(v.points, px(LEAF_STEP)));
        const borderSpots = stations(border, px(LEAF_STEP));
        [...spots.flat(), ...borderSpots].forEach(spot => { if (rng() < VINE_FLOWER_CHANCE) plant(spot, px(FLOWER_MAX)); });

        const leaves = [], tendrils = [];
        borderSpots.forEach(spot => [-1, 1].forEach(side => {
            const base = along(spot, heading(spot.angle + side * Math.PI / 2), px(BORDER_LEAF_BASE));
            sprout(base, spot.angle + side * (1.15 + jitter(0.35)));
        }));
        spots.forEach(vineSpots => vineSpots.forEach((spot, i) => {
            const side = i % 2 ? 1 : -1;
            const isGrown = sprout(spot, spot.angle + side * (1.05 + jitter(0.3)));
            const size = px(TENDRIL_SIZE);
            if (isGrown || rng() > TENDRIL_CHANCE) return;
            const angle = spot.angle + side * 0.9;
            const middle = along(spot, heading(angle), size);
            if (roomAt(middle, size) < size) return;
            tendrils.push({ x: spot.x, y: spot.y, angle, size, side });
            taken.add({ ...middle, radius: size });
        }));

        const foliage = FOLIAGE.map(layer => scatterFoliage(maze, outline, layer, floorDistance, rng));
        const overlays = vines.flatMap(v => scatterOverlay(v.points, VINE_COVER, maze, floorDistance, rng))
            .concat(scatterOverlay(border, BORDER_COVER, maze, floorDistance, rng));
        return { border, corners, foliage, vines, leaves, overlays, tendrils, flowers };
    }

    return { grow, createFloorDistance };
})();

if (typeof module !== 'undefined') module.exports = HedgeFlora;
