const test = require('node:test');
const assert = require('node:assert/strict');
const Organic = require('../js/organic-maze.js');
const HedgeFlora = require('../js/hedge-flora.js');
const HedgeRenderer = require('../js/hedge-renderer.js');
const Woodcut = require('../js/woodcut.js');

const LEAN = 0.05;       // Allowed overhang onto a path, as a fraction of spacing
const EPSILON = 1e-6;
const MIN_FLOWERS = 40;
const VINE_BOW = 0.25;   // How far a rounded vine may stray from its wall, as a fraction of spacing
const samples = [1, 7, 42].map(seed => {
    const maze = Organic.generate({ seed });
    return { maze, flora: HedgeFlora.grow(maze), floorDistance: HedgeFlora.createFloorDistance(maze) };
});

test('flowers never overlap each other', () => {
    samples.forEach(({ flora: { flowers } }) => {
        assert.ok(flowers.length > MIN_FLOWERS);
        flowers.forEach((a, i) => flowers.slice(i + 1).forEach(b =>
            assert.ok(Organic.distance(a, b) >= a.radius + b.radius - EPSILON)));
    });
});

test('flowers and leaves leave the paths readable', () => {
    samples.forEach(({ maze, flora, floorDistance }) => {
        const limit = -LEAN * maze.spacing - EPSILON;
        flora.flowers.forEach(f => assert.ok(floorDistance(f).gap - f.radius >= limit));
        assert.ok(flora.leaves.length > flora.flowers.length);
        [...flora.leaves, ...flora.overlays, ...flora.foliage.flat()].forEach(leaf => {
            const middle = Organic.along(leaf, { x: Math.cos(leaf.angle), y: Math.sin(leaf.angle) }, leaf.length / 2);
            assert.ok(floorDistance(middle).gap > 0);
        });
    });
});

test('flowers leave both gates in view', () => {
    samples.forEach(({ maze, flora }) => [maze.entrance, maze.exit].forEach(id => {
        const reach = Organic.GATE_RADIUS * maze.spacing;
        flora.flowers.forEach(f =>
            assert.ok(Organic.distance(f, Organic.gateEnd(maze, id)) >= reach + f.radius - EPSILON));
    }));
});

test('vines stay inside the hedge', () => {
    samples.forEach(({ maze, flora, floorDistance }) => flora.vines.forEach(vine =>
        vine.points.forEach(p => assert.ok(floorDistance(p).gap > 0, `seed ${maze.seed} at ${p.x},${p.y}`))));
});

test('a vine closes every wall', () => {
    const toSegment = (p, a, b) => {
        const dx = b.x - a.x, dy = b.y - a.y;
        const t = ((p.x - a.x) * dx + (p.y - a.y) * dy) / (dx * dx + dy * dy || 1);
        return Organic.distance(p, Organic.along(a, { x: dx, y: dy }, Math.min(1, Math.max(0, t))));
    };
    // The smallest wall in this second maze once stayed bare and looked like a way through
    const short = Organic.generate({ seed: 5, width: 400, height: 500, spacing: 26 });
    [samples[0], { maze: short, flora: HedgeFlora.grow(short) }].forEach(({ maze, flora }) => {
        const { vertices, edges } = maze.walls;
        edges.forEach(({ a, b }) => {
            const middle = Organic.midpoint(vertices[a], vertices[b]);
            const gap = Math.min(...[...flora.vines.map(v => v.points), flora.border]
                .flatMap(points => points.slice(1).map((p, i) => toSegment(middle, points[i], p))));
            assert.ok(gap < VINE_BOW * maze.spacing, `seed ${maze.seed}: ${gap / maze.spacing} at ${middle.x},${middle.y}`);
        });
    });
});

test('plants stay on the sheet and are never cut off', () => {
    samples.forEach(({ maze, flora }) => {
        const tips = [...flora.leaves, ...flora.overlays, ...flora.foliage.flat()].map(l =>
            ({ ...Organic.along(l, { x: Math.cos(l.angle), y: Math.sin(l.angle) }, l.length * 0.95), radius: 0 }));
        [...tips, ...flora.flowers, ...flora.corners].forEach(p => {
            assert.ok(Math.min(p.x, p.y, maze.width - p.x, maze.height - p.y) >= p.radius - EPSILON);
        });
    });
});

test('the hedge is layered with leaves, back to front', () => {
    samples.forEach(({ maze, flora }) => {
        assert.equal(flora.foliage.length, Woodcut.FOLIAGE.length);
        flora.foliage.forEach(layer => assert.ok(layer.length > maze.cells.length));
    });
});

test('a closed vine frames the maze, just outside its outer cells', () => {
    samples.forEach(({ maze, flora: { border } }) => {
        const [topLeft, , bottomRight] = Organic.outlinePoints(maze);
        assert.deepEqual(border[0], border[border.length - 1]);
        border.forEach(p => {
            const outside = Math.max(topLeft.x - p.x, p.x - bottomRight.x, topLeft.y - p.y, p.y - bottomRight.y);
            assert.ok(outside > 0 && outside < 0.3 * maze.spacing);
        });
    });
});

test('leaves of every kind lie across the vines', () => {
    samples.forEach(({ flora: { overlays } }) =>
        assert.deepEqual([...new Set(overlays.map(l => l.kind))].sort(), Object.keys(Woodcut.OVERLAYS).sort()));
});

test('the sheet is transparent: only stems are printed besides the plants', () => {
    const svg = HedgeRenderer.toSvg(samples[0].maze, samples[0].flora);
    const marks = svg.slice(svg.indexOf('</defs>'));
    const fills = new Set([...marks.matchAll(/(?:fill|stroke)="([^"]+)"/g)].map(m => m[1]));
    assert.deepEqual([...fills].sort(), [Woodcut.COLORS.ink, ...Woodcut.COLORS.stem].sort());
});

test('the print uses only the palette', () => {
    const allowed = new Set(['none', ...JSON.stringify(Woodcut.COLORS).match(/#[0-9a-f]{6}/g)]);
    const svg = HedgeRenderer.toSvg(samples[0].maze, samples[0].flora);
    [...svg.matchAll(/(?:fill|stroke)="([^"]+)"/g)].forEach(m => assert.ok(allowed.has(m[1]), m[1]));
});

test('the SVG is standalone, valid and repeatable', () => {
    const { maze, flora } = samples[0];
    const svg = HedgeRenderer.toSvg(maze, flora);
    assert.equal(svg, HedgeRenderer.toSvg(maze, HedgeFlora.grow(maze)));
    assert.doesNotMatch(svg, /NaN|undefined|Infinity/);
    const ids = new Set([...svg.matchAll(/ id="([^"]+)"/g)].map(m => m[1]));
    [...svg.matchAll(/href="#([^"]+)"/g)].forEach(m => assert.ok(ids.has(m[1]), m[1]));
});

test('buds bloom beside the trail, and only there', () => {
    samples.forEach(({ maze, flora }) => {
        const route = maze.solution;
        const open = HedgeFlora.budsAlong(maze, flora.buds, route);
        const trail = Organic.routePoints(maze, route);
        const far = open.filter(b => Math.min(...trail.map(p => Organic.distance(p, b))) > maze.spacing);
        assert.deepEqual(far, []);
        route.slice(2).forEach((_, i) => {
            const before = new Set(HedgeFlora.budsAlong(maze, flora.buds, route.slice(0, i + 1)));
            const after = new Set(HedgeFlora.budsAlong(maze, flora.buds, route.slice(0, i + 2)));
            assert.ok([...before].every(b => after.has(b)));
        });
        assert.ok(open.length < flora.buds.length);
    });
});

test('flowers line the whole trail without a bare stretch', () => {
    const NEAR = 0.45, LONGEST_GAP = 0.6; // In spacings
    samples.forEach(({ maze, flora }) => {
        const open = HedgeFlora.budsAlong(maze, flora.buds, maze.solution);
        const trail = Organic.routePoints(maze, maze.solution);
        let bare = 0;
        trail.slice(1).forEach((p, i) => {
            bare += Organic.distance(trail[i], p) / maze.spacing;
            if (open.some(b => Organic.distance(b, p) < NEAR * maze.spacing)) bare = 0;
            assert.ok(bare < LONGEST_GAP, `seed ${maze.seed} at ${p.x},${p.y}`);
        });
    });
});

test('buds keep off the paths', () => {
    samples.forEach(({ flora, floorDistance }) => flora.buds.forEach(b => assert.ok(floorDistance(b).gap > 0)));
});
