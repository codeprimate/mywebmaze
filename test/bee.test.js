const test = require('node:test');
const assert = require('node:assert/strict');
const Bee = require('../js/bee.js');

const p = (x, y) => ({ x, y });
const trail = [p(0, 0), p(1, 0), p(2, 0)];

test('the bee flies on along a longer trail', () => {
    assert.deepEqual(Bee.flightPath(trail, [...trail, p(3, 0)]), [p(2, 0), p(3, 0)]);
});

test('the bee flies back along the trail it came by', () => {
    assert.deepEqual(Bee.flightPath(trail, [p(0, 0)]), [p(2, 0), p(1, 0), p(0, 0)]);
});

test('the bee goes back to the fork before it takes another way', () => {
    assert.deepEqual(Bee.flightPath(trail, [p(0, 0), p(1, 0), p(1, 1)]), [p(2, 0), p(1, 0), p(1, 1)]);
});
