const test = require('node:test');
const assert = require('node:assert/strict');
const MazeScore = require('../js/maze-score.js');

test('stars drop as the path grows past the shortest one', () => {
    const cases = [[0.9, 5], [1, 5], [1.01, 4], [1.1, 4], [1.25, 3], [1.5, 2], [2, 1], [2.01, 0]];
    cases.forEach(([ratio, stars]) => assert.equal(MazeScore.starsFor(ratio), stars, `ratio ${ratio}`));
});

test('times read as minutes and seconds', () => {
    assert.equal(MazeScore.formatTime(0), '00:00');
    assert.equal(MazeScore.formatTime(61999), '01:01');
    assert.equal(MazeScore.formatTime(MazeScore.goalTime(150)), '01:00');
});
