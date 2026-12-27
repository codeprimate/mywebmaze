const test = require('node:test');
const assert = require('node:assert/strict');
const Organic = require('../js/organic-maze.js');
const HedgeFlora = require('../js/hedge-flora.js');
const HedgeRenderer = require('../js/hedge-renderer.js');
const Woodcut = require('../js/woodcut.js');

const LEAN = 0.05;       // Allowed overhang onto a path, as a fraction of spacing
const EPSILON = 1e-6;
const MIN_FLOWERS = 40;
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
        [...flora.leaves, ...flora.foliage.flat()].forEach(leaf => {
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

test('plants stay inside the hedge outline', () => {
    samples.forEach(({ flora }) => {
        const edges = Organic.polygonEdges(flora.outline);
        [...flora.leaves, ...flora.flowers].forEach(p => assert.ok(Organic.insideConvex(edges, p)));
    });
});

test('the hedge is layered with leaves, back to front', () => {
    samples.forEach(({ maze, flora }) => {
        assert.equal(flora.foliage.length, Woodcut.FOLIAGE.length);
        flora.foliage.forEach(layer => assert.ok(layer.length > maze.cells.length));
    });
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
