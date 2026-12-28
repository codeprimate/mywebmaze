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
    const { COLORS, n, at } = Cut;
    const INK = COLORS.ink;

    const PLANT_UNITS = 100;

    // Lengths below are fractions of the maze's `spacing`
    const VINE_WIDTH = 0.085;
    const VINE_INK = 0.036;
    const TENDRIL_WIDTH = 0.045;

    const polyline = points => `M${points.map(p => at(p.x, p.y)).join('L')}`;

    /** Pale stems with inked edges. All ink goes down first, so joints merge. */
    function stems(maze, flora) {
        const px = fraction => fraction * maze.spacing;
        const curls = flora.tendrils.map(tendrilPoints);
        const bands = extra => [
            Cut.ribbon(flora.border, () => px(VINE_WIDTH) + extra),
            ...flora.vines.map(v => Cut.ribbon(v.points, t => px(VINE_WIDTH) * (v.isLoose ? 1 - 0.45 * t : 1) + extra)),
            ...curls.map(points => Cut.ribbon(points, t => px(TENDRIL_WIDTH) * (1 - 0.5 * t) + extra))
        ].join('');
        return `<path d="${bands(2 * px(VINE_INK))}" fill="${INK}"/><path d="${bands(0)}" fill="${COLORS.stem}"/>`;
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

    function symbols() {
        const define = (name, drawings) => drawings.map((art, i) => `<g id="${name}-${i}">${art}</g>`).join('');
        return Object.entries(Cut.FLOWERS).map(([kind, drawings]) => define(kind, drawings)).join('')
            + Cut.FOLIAGE.map((drawings, i) => define(`leaf-${i}`, drawings)).join('')
            + define('ivy', Cut.LEAVES)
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
            stems(maze, flora),
            ...flora.leaves.map(l => placeLeaf(`ivy-${l.variant}`, l)),
            ...flora.flowers.map((f, k) => place(tinted(f.kind, Cut.FLOWERS[f.kind], k), f.x, f.y, f.angle, f.radius)),
            ...flora.corners.map(c => place('rose-0', c.x, c.y, 0, c.radius)),
            gate(maze, maze.entrance, 'sun'),
            gate(maze, maze.exit, 'moon')
        ];
        return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${width} ${height}" width="${width}" height="${height}">`
            + `<defs>${symbols()}</defs>${layers.join('\n')}</svg>`;
    }

    return { toSvg, polyline };
})();

if (typeof module !== 'undefined') module.exports = HedgeRenderer;
