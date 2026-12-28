const test = require('node:test');
const assert = require('node:assert/strict');
const Twine = require('../js/twine.js');

const LINE = [{ x: 0, y: 0 }, { x: 600, y: 0 }];
const RING = Array.from({ length: 61 }, (_, i) => ({ x: 100 * Math.cos(i % 60 * Math.PI / 30), y: 100 * Math.sin(i % 60 * Math.PI / 30) }));
const STYLE = { width: 6, reach: 9, wavelength: 80, step: 1 };

/** The strand printed last at a point along the cord, out of two that cross there. */
const onTop = (cord, a, b, i) => cord.passes.filter(p => (p.strand === a || p.strand === b) && p.from <= i && i <= p.to).pop().strand;

/** Every place where two strands of a straight cord cross: { a, b, i }. */
function findCrossings({ strands }) {
    const result = [];
    strands.forEach((first, a) => strands.slice(a + 1).forEach((second, k) => {
        const gap = i => first.points[i].y - second.points[i].y;
        for (let i = 80; i < 520; i++) if (gap(i) * gap(i + 1) < 0) result.push({ a, b: a + 1 + k, i });
    }));
    return result.sort((p, q) => p.i - q.i);
}

for (const [name, winding] of [['twist', Twine.TWIST], ['plait', Twine.PLAIT]]) {
    test(`strands of a ${name} pass over and under in turn`, () => {
        const cord = Twine.wind(LINE, { ...STYLE, winding });
        const crossings = findCrossings(cord);
        assert.ok(crossings.length > 8);
        cord.strands.forEach((_, s) => {
            const isOver = crossings.filter(c => c.a === s || c.b === s).map(c => onTop(cord, c.a, c.b, c.i) === s);
            isOver.slice(1).forEach((over, i) => assert.notEqual(over, isOver[i], `strand ${s}, crossing ${i}`));
        });
    });
}

test('a closed plait meets itself', () => {
    const { strands } = Twine.wind(RING, { ...STYLE, winding: Twine.PLAIT });
    strands.forEach(({ points }) => {
        const last = points[points.length - 1];
        assert.ok(Math.hypot(points[0].x - last.x, points[0].y - last.y) < 1e-6);
    });
});

test('very short vines still print', () => {
    const cord = Twine.wind([{ x: 0, y: 0 }, { x: 2, y: 0 }], { ...STYLE, step: 3, winding: Twine.TWIST });
    assert.doesNotMatch(Twine.draw(cord, { ink: 1, inkColor: '#000', tints: ['#fff'] }), /NaN|undefined|Infinity/);
});
