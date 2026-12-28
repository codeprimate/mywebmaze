/**
 * Woodcut - SVG path helpers and plant drawings that look cut with a gouge.
 *
 * Black line over flat tints, like a print coloured by hand. Every mark is a
 * filled shape that swells and tapers. Depth comes from pale leaves over dark ones. Plants are drawn 100 units in size.
 */
const Woodcut = (function() {
    // Muted pigments. Lists hold tints that are dealt out in turn.
    const COLORS = {
        ink: '#1b1914',
        cream: '#f2e6c9',                                    // Glints, and the edge of a drawn route
        stem: ['#c99f66', '#a97d4a', '#dcb983'],             // One for each strand of a cord
        underLeaf: '#34543a',
        underVein: '#7f9d70',
        hedgeLeaf: ['#6f8f52', '#7f9c58', '#5f8250'],
        ivy: ['#a3b96c', '#b5c47c', '#93ad63', '#c0c987'],
        sepal: '#7f9c58',
        pollen: '#e2b045',
        sun: { ray: '#d98a35', glint: '#e9b94f', face: '#f1cf72' },
        moon: { night: '#3f4f78', rim: '#98a3c4', face: '#f4ead0' },
        bud: { green: '#e4f0b2', sepal: '#7f9c58' },
        bloom: [['#3b78cf', '#5f9be6'], ['#4f8bdc', '#7db2f0']],  // Blue marks the player's trail, so nothing else is
        flowers: {
            rose: [['#b23a42', '#cf6a66'], ['#d98c86', '#ecbcae']],
            briar: [['#e6a9a4'], ['#f3dccb'], ['#c9566a']],
            daisy: [['#f8f0dc'], ['#eac75f']],
            lily: [['#8d6a9c', '#b196bd'], ['#cf7a35', '#e09b55']],
            holly: [['#5a7f4e', '#b5332e']]
        }
    };
    const INK = COLORS.ink;
    const OUTLINE = 7; // Outline weight of plants, in plant units

    const n = value => Number(value.toFixed(1));
    const at = (x, y) => `${n(x)} ${n(y)}`;
    const times = (count, draw) => Array.from({ length: count }, (_, i) => draw(i)).join('');
    const rotate = (turn, art) => `<g transform="rotate(${n(turn)})">${art}</g>`;
    const shape = (d, fill, weight = OUTLINE) =>
        `<path d="${d}" fill="${fill}" stroke="${INK}" stroke-width="${weight}" stroke-linejoin="round"/>`;
    const cuts = (...paths) => `<path d="${paths.join('')}" fill="${INK}"/>`;
    const disc = (r, fill, cx = 0, cy = 0) => `<circle cx="${n(cx)}" cy="${n(cy)}" r="${n(r)}" fill="${fill}"/>`;

    /** One gouge cut: `width` wide near its start, tapering to a point. `bow` bends it. */
    function wedge(x1, y1, x2, y2, width, bow = 0) {
        const length = Math.hypot(x2 - x1, y2 - y1) || 1;
        const nx = -(y2 - y1) / length, ny = (x2 - x1) / length;
        const side = s => at(x1 + (x2 - x1) * 0.35 + nx * (s * width + bow), y1 + (y2 - y1) * 0.35 + ny * (s * width + bow));
        return `M${at(x1 + nx * width / 3, y1 + ny * width / 3)}Q${side(1)} ${at(x2, y2)}Q${side(-1)} ${at(x1 - nx * width / 3, y1 - ny * width / 3)}Z`;
    }

    /** Filled band along a polyline. `widthAt(t)` gives its full width, t from 0 to 1. */
    function ribbon(points, widthAt) {
        const left = [], right = [];
        points.forEach((p, i) => {
            const a = points[Math.max(0, i - 1)], b = points[Math.min(points.length - 1, i + 1)];
            const length = Math.hypot(b.x - a.x, b.y - a.y) || 1;
            const half = widthAt(i / (points.length - 1)) / 2;
            const nx = -(b.y - a.y) / length * half, ny = (b.x - a.x) / length * half;
            left.push(at(p.x + nx, p.y + ny));
            right.unshift(at(p.x - nx, p.y - ny));
        });
        return `M${left.join('L')}L${right.join('L')}Z`;
    }

    // --- Leaves: stalk at 0 0, tip pointing up at 0 -100 ---------------------

    /**
     * Ivy leaf: a long centre lobe, two shorter side lobes that reach forward,
     * and rounded shoulders around a heart-shaped base. Every edge is curved,
     * because straight sides and equal lobes read as a star.
     * `wide`, `reach` and `lean` vary the leaf.
     */
    function ivyLeaf({ wide, reach, lean }, index) {
        // Half of the outline, from the base notch to the tip. `s` mirrors it.
        const half = s => {
            const x = value => s * value * wide;
            return {
                shoulder: [[x(8), 5], [x(31), 7], [x(39), -10]],
                arm: [[x(45), -22], [x(44), -34], [x(56), -46 - reach]],
                sinus: [[x(44), -47 - reach], [x(33), -47], [x(25), -55]],
                tip: [[x(31), -70], [x(13) + lean, -84], [lean, -103]]
            };
        };
        const curve = points => `C${points.map(p => at(...p)).join(' ')}`;
        /** The same curve walked backwards, ending at `end`. */
        const back = (points, end) => curve([points[1], points[0], end]);
        const r = half(1), l = half(-1), notch = [0, -12];
        const outline = `M${at(...notch)}${curve(r.shoulder)}${curve(r.arm)}${curve(r.sinus)}${curve(r.tip)}`
            + `${back(l.tip, l.sinus[2])}${back(l.sinus, l.arm[2])}${back(l.arm, l.shoulder[2])}${back(l.shoulder, notch)}Z`;

        const side = s => [
            wedge(0, -14, s * 44 * wide, -42 - reach * 0.8, 4.6, s * 5),  // Side lobe
            wedge(0, -13, s * 27 * wide, -7, 3.4, s * 3),                 // Shoulder
            wedge(lean * 0.3, -44, s * 15 * wide + lean * 0.5, -60, 3.2, s * 2),
            wedge(lean * 0.5, -61, s * 11 * wide + lean * 0.7, -75, 2.8, s * 2)
        ];
        return `<path d="M0 10Q3 0 0 -14" fill="none" stroke="${INK}" stroke-width="7" stroke-linecap="round"/>` + shape(outline, COLORS.ivy[index], 6)
            + cuts(wedge(0, -13, lean * 0.85, -91, 5.4), ...side(1), ...side(-1));
    }

    const LEAVES = [
        { wide: 1, reach: 0, lean: 0 },
        { wide: 0.9, reach: 5, lean: 7 },
        { wide: 1.05, reach: -3, lean: -6 },
        { wide: 0.84, reach: 3, lean: -4 }
    ].map(ivyLeaf);

    /** Pointed oval leaf. Dark leaves have their veins cut out in a pale line. */
    function hedgeLeaf(fill, line) {
        const outline = 'M0 0C-30 -14 -36 -58 0 -100C36 -58 30 -14 0 0Z';
        const veins = [-26, -44, -61].flatMap((y, i) => [-1, 1].map(s => wedge(0, y, s * (19 - i * 3), y - 15, 3.6)));
        return `<path d="${outline}" fill="${fill}" stroke="${line}" stroke-width="${OUTLINE}" stroke-linejoin="round"/>`
            + `<path d="${wedge(0, -4, 0, -90, 5)}${veins.join('')}" fill="${line}"/>`;
    }

    /** Heart-shaped leaf with veins that curve up from its base. */
    const heartLeaf = fill => shape('M0 0C-14 12 -47 6 -45 -30C-43 -62 -14 -74 0 -100C14 -74 43 -62 45 -30C47 6 14 12 0 0Z', fill)
        + cuts(wedge(0, -2, 0, -86, 5.5), ...[-1, 1].flatMap(s => [
            wedge(0, -8, s * 32, -40, 4.2, s * 5), wedge(0, -34, s * 20, -62, 3.6, s * 3)]));

    /** Three leaflets on a stalk. */
    const sprig = ([side, middle]) => `<path d="M0 0Q3 -22 0 -42" fill="none" stroke="${INK}" stroke-width="7" stroke-linecap="round"/>`
        + [[-62, -14, 0.58, side], [58, -20, 0.55, side], [0, -38, 0.62, middle]].map(([turn, y, size, fill]) =>
            `<g transform="translate(0 ${y})rotate(${turn})scale(${size})">${hedgeLeaf(fill, INK)}</g>`).join('');

    // Leaves that lie across the vines. Each kind lists its tints.
    const OVERLAYS = {
        ivy: LEAVES,
        oval: COLORS.hedgeLeaf.map(fill => hedgeLeaf(fill, INK)),
        heart: [COLORS.ivy[2], COLORS.hedgeLeaf[1], COLORS.ivy[0]].map(heartLeaf),
        sprig: [[COLORS.hedgeLeaf[2], COLORS.hedgeLeaf[1]], [COLORS.hedgeLeaf[0], COLORS.ivy[1]]].map(sprig)
    };

    // Back to front, matching HedgeFlora's foliage layers. Each layer lists its tints.
    const FOLIAGE = [
        [hedgeLeaf(COLORS.underLeaf, COLORS.underVein)],
        COLORS.hedgeLeaf.map(fill => hedgeLeaf(fill, INK))
    ];

    // --- Flowers: centred on 0 0, radius 100 ---------------------------------

    const roundPetal = (reach, width) =>
        `M0 0C${-width * 0.7} ${-reach * 0.25} ${-width * 1.25} ${-reach} ${-width * 0.35} ${-reach * 0.97}`
        + `Q0 ${-reach * 0.86} ${width * 0.35} ${-reach * 0.97}C${width * 1.25} ${-reach} ${width * 0.7} ${-reach * 0.25} 0 0Z`;
    const pointedPetal = (reach, width) =>
        `M0 0C${-width} ${-reach * 0.3} ${-width} ${-reach * 0.65} 0 ${-reach}C${width} ${-reach * 0.65} ${width} ${-reach * 0.3} 0 0Z`;
    const ring = (count, offset, art) => times(count, i => rotate(offset + i * 360 / count, art));
    /** Black eye of a flower, dotted with pollen. */
    const eye = (radius, count, dot, orbit) => disc(radius, INK) + disc(dot, COLORS.pollen)
        + times(count, i => disc(dot, COLORS.pollen, orbit * Math.cos(i * 2 * Math.PI / count), orbit * Math.sin(i * 2 * Math.PI / count)));

    /** Wild briar rose: five petals, a burst of stamens, sepals between. */
    const briar = ([petal]) => ring(5, 36, shape(pointedPetal(100, 20), COLORS.sepal) + cuts(wedge(0, -60, 0, -92, 4)))
        + ring(5, 0, shape(roundPetal(94, 60), petal) + cuts(
            wedge(-24, -78, 22, -80, 4, -5), wedge(0, -22, 0, -66, 5),
            wedge(-7, -22, -17, -56, 4.5), wedge(7, -22, 17, -56, 4.5), wedge(-12, -18, -30, -44, 4), wedge(12, -18, 30, -44, 4)))
        + eye(21, 6, 4.2, 12.5);

    /** Garden rose: three rounds of petals about a curled heart. */
    const rose = ([outer, inner]) => {
        const layer = (count, offset, reach, width, fill) => ring(count, offset, shape(roundPetal(reach, width), fill) + cuts(
            ...[-0.34, 0, 0.34].map(k => wedge(k * width * 0.7, -reach * 0.6, k * width, -reach * 0.83, 4.5))));
        const heart = `<path d="M-13 5A14 14 0 1 1 9 11M-5 2A6 6 0 1 1 5 4" fill="none" stroke="${INK}" stroke-width="6" stroke-linecap="round"/>`;
        return ring(5, 36, shape(pointedPetal(100, 18), COLORS.sepal))
            + layer(5, 0, 96, 60, outer) + layer(5, 36, 69, 44, inner) + layer(4, 10, 45, 32, outer)
            + shape('M-22 0A22 22 0 1 0 22 0A22 22 0 1 0 -22 0Z', inner) + heart;
    };

    const daisy = ([petal]) => ring(13, 0, shape('M0 0C-18 -40 -20 -98 0 -98C20 -98 18 -40 0 0Z', petal) + cuts(wedge(0, -32, 0, -78, 4.5)))
        + eye(29, 8, 4.4, 18);

    const lily = ([outer, inner]) => ring(3, 60, shape(pointedPetal(98, 38), outer) + cuts(wedge(0, -20, 0, -82, 6), wedge(8, -30, 13, -62, 4), wedge(-8, -30, -13, -62, 4)))
        + ring(3, 0, shape(pointedPetal(100, 40), inner) + cuts(wedge(0, -20, 0, -84, 6), wedge(9, -30, 15, -64, 4), wedge(-9, -30, -15, -64, 4)))
        + times(6, i => rotate(i * 60 + 30, cuts(wedge(0, 0, 0, -34, 4)) + disc(5, COLORS.pollen, 0, -36))) + disc(9, INK);

    /** Three holly leaves behind three berries. */
    const holly = ([leaf, berry]) => ring(3, 0, shape('M0 0Q-12 -14 -30 -20Q-20 -32 -36 -46Q-22 -54 -27 -72Q-10 -76 0 -100Q10 -76 27 -72Q22 -54 36 -46Q20 -32 30 -20Q12 -14 0 0Z', leaf)
        + cuts(wedge(0, -14, 0, -90, 6), ...[-1, 1].flatMap(s => [wedge(0, -34, s * 24, -45, 4), wedge(0, -56, s * 18, -68, 4)]),
            wedge(6, -26, 18, -26, 3.5)))
        + ring(3, 60, `<g transform="translate(0 -19)">${shape('M-17 0A17 17 0 1 0 17 0A17 17 0 1 0 -17 0Z', berry)}${cuts(wedge(9, -8, 6, 10, 6, -4))}${disc(3.5, COLORS.cream, -5, -6)}</g>`);

    /** kind -> drawings, one for each tint */
    const FLOWERS = Object.fromEntries(Object.entries({ briar, rose, daisy, lily, holly })
        .map(([kind, draw]) => [kind, COLORS.flowers[kind].map(draw)]));

    /** Closed bud, pointing up: folded petals held in a dark cup. */
    const bud = shape('M0 84C-74 74 -84 -22 -34 -66C-20 -78 -10 -84 0 -98C10 -84 20 -78 34 -66C84 -22 74 74 0 84Z', COLORS.bud.green, 13)
        + cuts(wedge(-6, -78, -26, 26, 9, 14), wedge(8, -74, 30, 10, 8, -10))
        + shape('M0 94C-54 92 -80 62 -72 18C-54 24 -42 34 -34 50C-26 34 -14 22 0 14C14 22 26 34 34 50C42 34 54 24 72 18C80 62 54 92 0 94Z', COLORS.bud.sepal, 11);

    /** The same bud in flower. */
    const bloom = ([petal, inner]) => ring(5, 0, shape(roundPetal(98, 64), petal, 9)
            + `<path d="${wedge(0, -30, 0, -80, 26)}" fill="${inner}"/>` + cuts(wedge(0, -24, 0, -62, 6)))
        + `<circle r="22" fill="${COLORS.pollen}" stroke="${INK}" stroke-width="8"/>`;

    const BLOOMS = COLORS.bloom.map(bloom);

    // --- Gate medallions: centred on 0 0, radius 100 --------------------------

    const circle = (r, fill, weight = OUTLINE) => shape(`M${-r} 0A${r} ${r} 0 1 0 ${r} 0A${r} ${r} 0 1 0 ${-r} 0Z`, fill, weight);
    const closedEye = (x, y, r) => `M${at(x - r, y)}Q${at(x, y + r)} ${at(x + r, y)}`;
    const line = (...paths) => `<path d="${paths.join('')}" fill="none" stroke="${INK}" stroke-width="5" stroke-linecap="round"/>`;

    /** Sun with a sleepy face, for the way in. */
    const sun = ring(8, 22.5, shape(pointedPetal(92, 26), COLORS.sun.glint) + cuts(wedge(0, -52, 0, -78, 5)))
        + ring(8, 0, shape(pointedPetal(100, 30), COLORS.sun.ray) + cuts(wedge(0, -52, 0, -88, 6)))
        + circle(50, COLORS.sun.face)
        + line(closedEye(-19, -9, 10), closedEye(19, -9, 10), 'M2 -8Q8 8 -3 10', 'M-19 21Q0 36 19 21');

    const star = (x, y, r) => `<g transform="translate(${at(x, y)})">`
        + `<path d="M0 ${-r}Q${at(r * 0.18, -r * 0.18)} ${r} 0Q${at(r * 0.18, r * 0.18)} 0 ${r}Q${at(-r * 0.18, r * 0.18)} ${-r} 0Q${at(-r * 0.18, -r * 0.18)} 0 ${-r}Z" fill="${COLORS.pollen}"/></g>`;

    /** Crescent moon in a night sky, for the way out. */
    const moon = circle(96, COLORS.moon.night, 8)
        + `<circle r="83" fill="none" stroke="${COLORS.moon.rim}" stroke-width="4"/>`
        + shape('M22 -64A67 67 0 1 0 22 64A66 66 0 0 1 22 -64Z', COLORS.moon.face)
        + line(closedEye(-44, -12, 7), 'M-50 21Q-43 29 -35 23')
        + star(34, -20, 19) + star(54, 19, 13) + star(22, 26, 10);

    const GATES = { sun, moon };

    return { COLORS, GATES, FLOWERS, BUD: bud, BLOOMS, OVERLAYS, FOLIAGE, n, at, ribbon, wedge };
})();

if (typeof module !== 'undefined') module.exports = Woodcut;
