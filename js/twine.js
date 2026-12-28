/**
 * Twine - winds stems around each other: a two-stem twist, or a three-stem plait.
 *
 * A cord is a set of strands that sway about one centre line. All strands are
 * printed flat, then again in passes. A pass starts where its strand swings
 * widest, clear of the others, goes over one of them, and ends under the next.
 * Passes go down in order along the cord, so each hides the end of one before.
 */
const Twine = (function() {
    const Cut = typeof module !== 'undefined' ? require('./woodcut.js') : Woodcut;
    const TURN = Math.PI * 2;

    // Sway of each strand as a function of its own phase, and the phases its passes span
    const TWIST = { count: 2, offset: Math.cos, passes: [[0, 1.5 * Math.PI]] };
    const PLAIT = { count: 3, offset: Math.sin, passes: [[Math.PI / 2, 7 * Math.PI / 6], [3 * Math.PI / 2, 13 * Math.PI / 6]] };
    const TUCK = 0.3;   // Share of a step
    const TIP = 1.3;    // Length of a stem's rounded end, in stem widths

    /** Points at an even step along a polyline, each with the unit normal there. */
    function resample(points, step) {
        const lengths = points.slice(1).map((p, i) => Math.hypot(p.x - points[i].x, p.y - points[i].y));
        const total = lengths.reduce((sum, length) => sum + length, 0);
        const count = Math.max(2, Math.round(total / step));
        const result = [];
        let segment = 0, passed = 0;
        for (let i = 0; i <= count; i++) {
            const target = total * i / count;
            while (segment < lengths.length - 1 && passed + lengths[segment] < target) passed += lengths[segment++];
            const a = points[segment], b = points[segment + 1];
            const t = lengths[segment] ? (target - passed) / lengths[segment] : 0;
            result.push({ x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t });
        }
        const isLoop = Math.hypot(points[0].x - points[points.length - 1].x, points[0].y - points[points.length - 1].y) < 1e-6;
        const last = result.length - 1;
        return {
            total, isLoop,
            points: result.map((p, i) => {
                const a = result[i > 0 ? i - 1 : isLoop ? last - 1 : 0];
                const b = result[i < last ? i + 1 : isLoop ? 1 : last];
                const length = Math.hypot(b.x - a.x, b.y - a.y) || 1;
                return { ...p, nx: -(b.y - a.y) / length, ny: (b.x - a.x) / length };
            })
        };
    }

    /**
     * Wind strands along a centre line.
     * @param {Object} style - { winding, width, reach, wavelength, step, taper } in px.
     *   `reach` is the furthest a strand sways. `taper` is the share of width lost by the end.
     * @returns {Object} cord: { strands: { points, widths }[], passes: { strand, from, to }[] }
     */
    function wind(centreLine, { winding, width, reach, wavelength, step, taper = 0 }) {
        const { points, total, isLoop } = resample(centreLine, step);
        const last = points.length - 1;
        const turns = isLoop ? Math.max(1, Math.round(total / wavelength)) : total / wavelength;
        const startOf = s => s / winding.count * TURN;
        // Loose ends come together, so a cord starts and stops as one stem
        const spread = i => isLoop ? 1 : Math.min(1, Math.min(i, last - i) / last * total / (wavelength / 4));
        const thin = i => 1 - taper * i / last;

        const strands = Array.from({ length: winding.count }, (_, s) => ({
            widths: points.map((_, i) => width * thin(i)),
            points: points.map((p, i) => {
                const offset = winding.offset(startOf(s) + i / last * turns * TURN) * reach * spread(i) * thin(i);
                return { x: p.x + p.nx * offset, y: p.y + p.ny * offset };
            })
        }));

        const passes = [];
        const stepAt = phase => Math.round(phase / TURN / turns * last);
        strands.forEach((_, strand) => winding.passes.forEach(([start, end]) => {
            for (let k = -2; k <= turns + 1; k++) {
                const from = stepAt(start - startOf(strand) + k * TURN), to = stepAt(end - startOf(strand) + k * TURN);
                if (to > 0 && from < last) passes.push({ strand, from: Math.max(0, from), to: Math.min(last, to), order: from });
            }
        }));
        return { strands, passes: passes.filter(p => p.to > p.from).sort((a, b) => a.order - b.order), isLoop };
    }

    /**
     * Part of a strand as a filled shape with Bezier sides. `extra` widens it.
     * The real ends of a stem are rounded to a tip. Where a pass begins or ends, `tuck`
     * draws the ink in a little, so that colour covers it.
     */
    function band({ points, widths }, { from, to, extra, isTuck, isLoop }) {
        const last = points.length - 1;
        const left = [], right = [];
        const directionAt = i => {
            const a = points[Math.max(0, i - 1)], b = points[Math.min(last, i + 1)];
            const length = Math.hypot(b.x - a.x, b.y - a.y) || 1;
            return { x: (b.x - a.x) / length, y: (b.y - a.y) / length };
        };
        for (let i = from; i <= to; i++) {
            const d = directionAt(i), half = (widths[i] + extra) / 2;
            let { x, y } = points[i];
            const isRealEnd = !isLoop && (i === 0 || i === last);
            if (isTuck && !isRealEnd && (i === from || i === to)) {
                const next = points[i === from ? i + 1 : i - 1];
                x += (next.x - x) * TUCK;
                y += (next.y - y) * TUCK;
            }
            left.push([x - d.y * half, y + d.x * half]);
            right.unshift([x + d.y * half, y - d.x * half]);
        }
        const at = p => Cut.at(p[0], p[1]);
        const middle = (a, b) => [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
        const side = line => line.slice(1, -1).map((p, i) =>
            `Q${at(p)} ${at(i === line.length - 3 ? line[line.length - 1] : middle(p, line[i + 2]))}`).join('')
            || `L${at(line[line.length - 1])}`;
        /** Curve round the end at point i, bulging `way` along the stem, on to `target`. */
        const cap = (i, way, target) => {
            if (isLoop || (i !== 0 && i !== last)) return `L${at(target)}`;
            const d = directionAt(i), reach = way * ((widths[i] * TIP) + extra);
            return `Q${at([points[i].x + d.x * reach, points[i].y + d.y * reach])} ${at(target)}`;
        };
        return `M${at(left[0])}${side(left)}${cap(to, 1, right[0])}${side(right)}${cap(from, -1, left[0])}Z`;
    }

    /** Slanted cuts that make a thick strand look twisted. */
    function grain({ points, widths }, { from, to }, { every, width }) {
        const marks = [];
        for (let i = Math.ceil((from + 1) / every) * every; i < to; i += every) {
            const a = points[i - 1], b = points[i + 1];
            const nx = -(b.y - a.y), ny = b.x - a.x, length = Math.hypot(nx, ny) || 1;
            const half = widths[i] / 2 / length;
            marks.push(Cut.wedge(a.x + nx * half, a.y + ny * half, b.x - nx * half * 0.4, b.y - ny * half * 0.4, width));
        }
        return marks.join('');
    }

    /**
     * Print one cord.
     * @param {Object} cord - Result of `wind`
     * @param {Object} print - { ink: outline px, inkColor, tints[], cuts: { every, width } | undefined }
     */
    function draw({ strands, passes, isLoop }, { ink, inkColor, tints, cuts }) {
        const path = (d, fill) => d ? `<path d="${d}" fill="${fill}"/>` : '';
        const whole = { from: 0, to: strands[0].points.length - 1 };
        const outline = (s, span) => band(strands[s], { ...span, extra: 2 * ink, isTuck: true, isLoop });
        const colour = (s, span) => path(band(strands[s], { ...span, extra: 0, isLoop }), tints[s % tints.length]);
        const marks = (s, span) => cuts ? grain(strands[s], span, cuts) : '';

        const all = strands.map((_, s) => s);
        return path(all.map(s => outline(s, whole)).join(''), inkColor)
            + all.map(s => colour(s, whole)).join('')
            + path(all.map(s => marks(s, whole)).join(''), inkColor)
            + passes.map(({ strand, from, to }) => path(outline(strand, { from, to }), inkColor)
                + colour(strand, { from, to }) + path(marks(strand, { from, to }), inkColor)).join('');
    }

    return { TWIST, PLAIT, wind, draw };
})();

if (typeof module !== 'undefined') module.exports = Twine;
