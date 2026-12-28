const test = require('node:test');
const assert = require('node:assert/strict');
const Organic = require('../js/organic-maze.js');

const SEEDS = [0, 1, 7, 42, 999999];
const SPACINGS = [42, 50, 60]; // The page's presets
const EPSILON = 1e-6;

const mazes = SEEDS.flatMap(seed => SPACINGS.map(spacing => Organic.generate({ seed, spacing })));
const openCells = maze => maze.cells.filter(c => c.isOpen);

/** Distance from a point to a segment. */
function toSegment(point, { p, q }) {
    const dx = q.x - p.x, dy = q.y - p.y;
    const t = ((point.x - p.x) * dx + (point.y - p.y) * dy) / (dx * dx + dy * dy || 1);
    const k = Math.min(1, Math.max(0, t));
    return Math.hypot(point.x - p.x - k * dx, point.y - p.y - k * dy);
}

test('a maze fits any sheet at the spacing chosen for it', () => {
    const phone = { width: 377, height: 581 }, sideways = { width: 820, height: 160 }, huge = { width: 3800, height: 1900 };
    assert.equal(Organic.fitSpacing(phone, 42), 42);
    [phone, sideways, huge].forEach(sheet => SPACINGS.forEach(wanted => {
        const { cells } = Organic.generate({ ...sheet, seed: 3, spacing: Organic.fitSpacing(sheet, wanted) });
        assert.ok(cells.length > 10 && cells.length < 1200, `${cells.length} cells on ${sheet.width}x${sheet.height}`);
    }));
});

test('the same seed gives the same maze', () => {
    const options = { seed: 5, spacing: 50 };
    assert.deepEqual(Organic.generate(options), Organic.generate(options));
});

test('different seeds give different mazes', () => {
    const [a, b] = [1, 2].map(seed => Organic.generate({ seed }));
    assert.notDeepEqual(a.cells.map(c => c.center), b.cells.map(c => c.center));
});

test('every open cell can be reached from the entrance', () => {
    mazes.forEach(maze => openCells(maze).forEach(cell =>
        assert.ok(Organic.findRoute(maze, maze.entrance, cell.id), `cell ${cell.id}, seed ${maze.seed}`)));
});

test('most of the maze is walkable', () => {
    mazes.forEach(maze => assert.ok(openCells(maze).length > maze.cells.length * 0.9,
        `seed ${maze.seed}, spacing ${maze.spacing}: ${openCells(maze).length}/${maze.cells.length}`));
});

test('without loops there is exactly one route between any two cells', () => {
    SEEDS.forEach(seed => {
        const open = openCells(Organic.generate({ seed, loopChance: 0 }));
        const doors = open.flatMap(c => c.links).filter(l => l.to !== Organic.OUTSIDE).length / 2;
        assert.equal(doors, open.length - 1);
    });
});

test('paths never cut into the hedge along a closed side', () => {
    mazes.forEach(maze => openCells(maze).forEach(cell => {
        const linked = new Set(cell.links.map(l => l.to));
        const closed = cell.edges.filter(e => !linked.has(e.neighbour));
        cell.links.forEach(link => link.track.forEach(point => closed.forEach(edge => {
            const hedge = toSegment(point, edge) - maze.pathRadius;
            assert.ok(hedge >= maze.halfHedge - EPSILON, `seed ${maze.seed}, cell ${cell.id}: ${hedge}`);
        })));
    }));
});

test('the solution draws as one unbroken line between the gates', () => {
    mazes.forEach(maze => {
        const points = Organic.routePoints(maze, maze.solution);
        points.slice(1).forEach((p, i) =>
            assert.ok(Organic.distance(p, points[i]) < maze.spacing, `gap at ${i}, seed ${maze.seed}`));
        assert.deepEqual(points[0], Organic.gateLink(maze, maze.entrance).door);
        assert.deepEqual(points.at(-1), Organic.gateLink(maze, maze.exit).door);
    });
});

test('a canvas too small for the spacing is rejected', () => {
    assert.throws(() => Organic.generate({ width: 100, height: 100, spacing: 64 }), /too small/);
    assert.throws(() => Organic.generate({ spacing: 0 }), /too small/);
});

test('phone-sized canvases work at every preset', () => {
    SEEDS.forEach(seed => SPACINGS.forEach(spacing =>
        assert.ok(Organic.generate({ seed, spacing, width: 320, height: 400 }).solution.length > 2)));
});
