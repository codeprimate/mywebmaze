/**
 * HedgeRenderer - prints a maze and its flora as a woodcut: one standalone SVG string.
 * It uses no DOM, so the same string is shown, downloaded and tested.
 *
 * The sheet is transparent and only plants are printed: paths are the space
 * left between them. A vine or its leaves close every wall.
 */
const HedgeRenderer = (function() {
    const isNode = typeof module !== 'undefined';
    const Organic = isNode ? require('./organic-maze.js') : OrganicMaze;
    const Cut = isNode ? require('./woodcut.js') : Woodcut;
    const Cord = isNode ? require('./twine.js') : Twine;
    const { COLORS, n, at } = Cut;
    const INK = COLORS.ink;

    const PLANT_UNITS = 100; // Radius or length of every drawing in Woodcut

    // Lengths below are fractions of the maze's `spacing`
    const VINE = { width: 0.062, reach: 0.045, wavelength: 0.62, step: 0.078 };     // Each of two stems
    const BORDER = { width: 0.12, reach: 0.17, wavelength: 1.5, step: 0.125 };      // Each of three stems
    const BLOOM_SIZE = 1.75;        // Of a bud. Large enough to hide it
    const VINE_TAPER = 0.4;
    const VINE_INK = 0.026;
    const BORDER_INK = 0.03;
    const BORDER_CUTS = { every: 2, width: 0.022 };
    const TENDRIL_WIDTH = 0.045;

    const polyline = points => `M${points.map(p => at(p.x, p.y)).join('L')}`;

    /** Curling tendrils, printed under the stems they grow from. */
    function curls(maze, flora) {
        const px = fraction => fraction * maze.spacing;
        const bands = extra => flora.tendrils.map(tendril =>
            Cut.ribbon(tendrilPoints(tendril), t => px(TENDRIL_WIDTH) * (1 - 0.5 * t) + extra)).join('');
        return `<path d="${bands(2 * px(VINE_INK))}" fill="${INK}"/><path d="${bands(0)}" fill="${COLORS.stem[0]}"/>`;
    }

    const scaled = (style, size) => Object.fromEntries(Object.entries(style).map(([key, value]) => [key, value * size]));

    /** Hedge vines: two stems twisted together. Branches come after their parents, so are printed first. */
    function vines(maze, flora) {
        const style = { ...scaled(VINE, maze.spacing), winding: Cord.TWIST };
        const print = { ink: VINE_INK * maze.spacing, inkColor: INK, tints: COLORS.stem.slice(0, 2) };
        return flora.vines.map(v => Cord.draw(Cord.wind(v.points, { ...style, taper: v.isLoose ? VINE_TAPER : 0 }), print))
            .reverse().join('');
    }

    /** The border: three stems in a plait. */
    function border(maze, flora) {
        const cord = Cord.wind(flora.border, { ...scaled(BORDER, maze.spacing), winding: Cord.PLAIT });
        const cuts = { every: BORDER_CUTS.every, width: BORDER_CUTS.width * maze.spacing };
        return Cord.draw(cord, { ink: BORDER_INK * maze.spacing, inkColor: INK, tints: COLORS.stem, cuts });
    }

    function tendrilPoints({ x, y, angle, size, side }) {
        const TURNS = 1.25, STEPS = 16, INNER = 0.3;
        const centre = Organic.along({ x, y }, { x: Math.cos(angle), y: Math.sin(angle) }, size);
        return Array.from({ length: STEPS + 1 }, (_, i) => {
            const t = i / STEPS;
            const turn = angle + Math.PI + side * t * TURNS * Math.PI * 2;
            return Organic.along(centre, { x: Math.cos(turn), y: Math.sin(turn) }, size * (1 - t * (1 - INNER)));
        });
    }

    const place = (id, x, y, degrees, size) =>
        `<use href="#${id}" transform="translate(${at(x, y)})rotate(${n(degrees)})scale(${(size / PLANT_UNITS).toFixed(3)})"/>`;

    /** Leaves are drawn pointing up, so turn them to their angle. */
    const placeLeaf = (id, leaf) => place(id, leaf.x, leaf.y, leaf.angle * 180 / Math.PI + 90, leaf.length);

    /** Id of the drawing for the nth plant of its sort, taking tints in turn. */
    const tinted = (name, drawings, index) => `${name}-${index % drawings.length}`;

    const define = (name, drawings) => drawings.map((art, i) => `<g id="${name}-${i}">${art}</g>`).join('');

    /** Drawings that `bloom` needs in its document. */
    const bloomSymbols = () => define('bloom', Cut.BLOOMS);

    /** A bud in flower, to lay over the print. */
    const bloom = (bud, index) =>
        place(tinted('bloom', Cut.BLOOMS, index), bud.x, bud.y, bud.angle * 180 / Math.PI, bud.radius * BLOOM_SIZE);

    function symbols() {
        return define('bud', [Cut.BUD]) + Object.entries(Cut.FLOWERS).map(([kind, drawings]) => define(kind, drawings)).join('')
            + Cut.FOLIAGE.map((drawings, i) => define(`leaf-${i}`, drawings)).join('')
            + Object.entries(Cut.OVERLAYS).map(([kind, drawings]) => define(kind, drawings)).join('')
            + Object.entries(Cut.GATES).map(([name, art]) => `<g id="${name}">${art}</g>`).join('');
    }

    function gate(maze, id, name) {
        const { x, y } = Organic.gateEnd(maze, id);
        return place(name, x, y, 0, Organic.GATE_RADIUS * maze.spacing);
    }

    /**
     * @param {Object} maze - Result of OrganicMaze.generate
     * @param {Object} flora - Result of HedgeFlora.grow
     * @returns {string} Complete SVG document
     */
    function toSvg(maze, flora) {
        const { width, height } = maze;
        const layers = [
            ...flora.foliage.flatMap((layer, i) => layer.map((l, k) => placeLeaf(tinted(`leaf-${i}`, Cut.FOLIAGE[i], k), l))),
            ...flora.leaves.map(l => placeLeaf(`ivy-${l.variant}`, l)),
            curls(maze, flora),
            vines(maze, flora),
            border(maze, flora),
            ...flora.overlays.map((l, k) => placeLeaf(tinted(l.kind, Cut.OVERLAYS[l.kind], k), l)),
            ...flora.buds.map(b => place('bud-0', b.x, b.y, b.angle * 180 / Math.PI + 90, b.radius)),
            ...flora.flowers.map((f, k) => place(tinted(f.kind, Cut.FLOWERS[f.kind], k), f.x, f.y, f.angle, f.radius)),
            ...flora.corners.map(c => place('rose-0', c.x, c.y, 0, c.radius)),
            gate(maze, maze.entrance, 'sun'),
            gate(maze, maze.exit, 'moon')
        ];
        return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${width} ${height}" width="${width}" height="${height}">`
            + `<defs>${symbols()}</defs>${layers.join('\n')}</svg>`;
    }

    return { toSvg, polyline, bloom, bloomSymbols, PLANT_UNITS };
})();

if (typeof module !== 'undefined') module.exports = HedgeRenderer;
