/**
 * HedgeRenderer - prints a maze and its flora as a woodcut: one standalone SVG string.
 * It uses no DOM, so the same string is shown, downloaded and tested.
 *
 * Printing order does the clipping. The block starts solid dark, paths are
 * cleared out of it, and leaves are layered over the hedge that remains.
 * Outside the frame the sheet is transparent.
 */
const HedgeRenderer = (function() {
    const isNode = typeof module !== 'undefined';
    const Organic = isNode ? require('./organic-maze.js') : OrganicMaze;
    const Cut = isNode ? require('./woodcut.js') : Woodcut;
    const { COLORS, n, at } = Cut;
    const INK = COLORS.ink;

    const PLANT_UNITS = 100;

    // Lengths below are fractions of the maze's `spacing`
    const PATH_INK = 0.045;
    const PATH_SHADE = 0.022;      // Shifts the cleared path so one bank prints heavier
    const VINE_WIDTH = 0.085;
    const VINE_INK = 0.036;
    const TENDRIL_WIDTH = 0.045;
    const FRAME_GAP = 0.075;
    const FRAME_WEIGHT = 0.1;

    const polyline = points => `M${points.map(p => at(p.x, p.y)).join('L')}`;

    /** Centre lines of every path, plus the rounded tips of dead ends. */
    function floorShapes(maze) {
        const open = maze.cells.filter(c => c.isOpen);
        const gates = [maze.entrance, maze.exit].map(id =>
            polyline([Organic.gateLink(maze, id).door, Organic.gateEnd(maze, id)]));
        return {
            lines: open.flatMap(c => c.links.map(l => polyline(l.track))).concat(gates).join(''),
            tips: open.filter(c => !c.isBend).map(c => `M${at(c.anchor.x, c.anchor.y)}h0`).join('')
        };
    }

    /** The whole floor in one colour, `grow` px wider than the path. */
    function floorLayer(maze, floor, color, grow) {
        return `<g fill="none" stroke="${color}" stroke-linecap="round" stroke-linejoin="round">`
            + `<path d="${floor.lines}" stroke-width="${n(2 * (maze.pathRadius + grow))}"/>`
            + `<path d="${floor.tips}" stroke-width="${n(2 * (maze.hubRadius + grow))}"/></g>`;
    }

    /** Pale stems with inked edges. All ink goes down first, so joints merge. */
    function stems(maze, flora) {
        const px = fraction => fraction * maze.spacing;
        const curls = flora.tendrils.map(tendrilPoints);
        const bands = extra => [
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

    /** Printer's double rule: heavy outside, fine inside, a rose on each corner. */
    function frame(maze, outline) {
        const px = fraction => fraction * maze.spacing;
        const rule = (grow, weight) => {
            const [a, , c] = outline;
            return `<rect x="${n(a.x - grow)}" y="${n(a.y - grow)}" width="${n(c.x - a.x + 2 * grow)}" height="${n(c.y - a.y + 2 * grow)}"`
                + ` fill="none" stroke="${INK}" stroke-width="${n(weight)}"/>`;
        };
        return {
            rules: rule(0, px(PATH_INK)) + rule(px(FRAME_GAP + FRAME_WEIGHT / 2), px(FRAME_WEIGHT)),
            corners: outline.map(p => place('rose-0', p.x, p.y, 0, px(0.36))).join('')
        };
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
        const { spacing, width, height } = maze;
        const floor = floorShapes(maze);
        const { rules, corners } = frame(maze, flora.outline);
        const shade = n(PATH_SHADE * spacing);
        const layers = [
            `<path d="${polyline(flora.outline)}Z" fill="${COLORS.ground}"/>`,
            rules,
            floorLayer(maze, floor, INK, PATH_INK * spacing),
            `<g transform="translate(${shade} ${shade})">${floorLayer(maze, floor, COLORS.path, 0)}</g>`,
            ...flora.foliage.flatMap((layer, i) => layer.map((l, k) => placeLeaf(tinted(`leaf-${i}`, Cut.FOLIAGE[i], k), l))),
            stems(maze, flora),
            ...flora.leaves.map(l => placeLeaf(`ivy-${l.variant}`, l)),
            ...flora.flowers.map((f, k) => place(tinted(f.kind, Cut.FLOWERS[f.kind], k), f.x, f.y, f.angle, f.radius)),
            corners,
            gate(maze, maze.entrance, 'sun'),
            gate(maze, maze.exit, 'moon')
        ];
        return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${width} ${height}" width="${width}" height="${height}">`
            + `<defs>${symbols()}</defs>${layers.join('\n')}</svg>`;
    }

    return { toSvg, polyline };
})();

if (typeof module !== 'undefined') module.exports = HedgeRenderer;
