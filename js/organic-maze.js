/**
 * OrganicMaze - gridless maze generation. Pure data: no DOM, no drawing.
 *
 * Data flow:
 *   seed -> sites -> convex cells -> eligible doors -> spanning tree -> tracks
 *
 * Every cell is a convex territory (a Voronoi cell). A track is a
 * Bezier whose control points all keep `need` clearance from the cell's other
 * edges. Distance to a line is linear and a Bezier stays in the hull of its control
 * points, so the whole track keeps that clearance. Paths cannot break through
 * a hedge, and no collision pass is needed.
 */
const OrganicMaze = (function() {
    const OUTSIDE = -1; // Neighbour id for the outer boundary

    const DEFAULTS = {
        width: 800,
        height: 600,
        spacing: 34,          // Typical distance between neighbouring cells, px
        seed: 1,
        loopChance: 0.03      // Extra doors, which create alternate routes
    };

    // Lengths below are fractions of `spacing`
    const PATH_RADIUS = 0.17; 
    const HALF_HEDGE = 0.06;        // Minimum hedge on each side of a cell edge
    const HUB_SCALE = 1.1;          // Dead ends are slightly wider than paths
    const MARGIN = 0.75;            // Room for the outer hedge and its leaves
    const GATE_REACH = 0.3;         // From the outermost cells to the middle of a gate
    const GATE_RADIUS = 0.43;
    const CONTROL_REACH = 0.4;      // How far a path runs straight out of a door
    const DEAD_END_SWAY = 0.3;      // Sideways curl at a dead end
    const VERTEX_MERGE = 0.04;

    const MOST_CELLS = 1100;        // Used by `fitSpacing`, as is the next
    const LEAST_ACROSS = 6;         // Spacings across the short side of a sheet
    const CELL_AREA = 0.8;          // Mean cell area, in spacing^2
    const CANDIDATES_PER_SITE = 12;
    const RELAX_STEPS = 4;          // More steps drift towards a honeycomb
    const SMOOTH_TURN_BIAS = 0.35;  // Favour flowing corridors over sharp turns
    const BRANCH_CHANCE = 0.2;      // Chance to grow from an older cell
    const TRACK_STEPS = 10;

    /** Park-Miller generator, matching MazeApp.Maze. Accepts any integer seed. */
    function createRng(seed) {
        const MODULUS = 2147483647;
        const MULTIPLIER = 16807;
        let value = Math.abs(Math.trunc(seed)) % MODULUS || 1;
        const next = () => {
            value = (value * MULTIPLIER) % MODULUS;
            return (value - 1) / (MODULUS - 1);
        };
        for (let i = 0; i < 3; i++) next(); // Small seeds start out correlated
        return next;
    }

    // --- Geometry -----------------------------------------------------------

    const distance = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
    const midpoint = (a, b) => ({ x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 });
    const along = (p, dir, length) => ({ x: p.x + dir.x * length, y: p.y + dir.y * length });

    /** Rectangle around all cells, grown by `grow` px. Clockwise from top left. */
    function outlinePoints(options, grow = 0) {
        const inset = MARGIN * options.spacing - grow;
        const right = options.width - inset, bottom = options.height - inset;
        return [
            { x: inset, y: inset }, { x: right, y: inset },
            { x: right, y: bottom }, { x: inset, y: bottom }
        ];
    }

    /**
     * Keep the part of a convex polygon where normal·p <= limit.
     * Each vertex carries `edge`, the neighbour across the edge that starts there.
     */
    function clipHalfPlane(polygon, normal, limit, edge) {
        const side = p => p.x * normal.x + p.y * normal.y - limit;
        const result = [];
        polygon.forEach((a, i) => {
            const b = polygon[(i + 1) % polygon.length];
            const da = side(a), db = side(b);
            if (da <= 0) result.push(a);
            if ((da <= 0) !== (db <= 0)) {
                const t = da / (da - db);
                result.push({
                    x: a.x + (b.x - a.x) * t,
                    y: a.y + (b.y - a.y) * t,
                    edge: da <= 0 ? edge : a.edge
                });
            }
        });
        return result;
    }

    function centroid(polygon) {
        let area = 0, x = 0, y = 0;
        polygon.forEach((a, i) => {
            const b = polygon[(i + 1) % polygon.length];
            const cross = a.x * b.y - b.x * a.y;
            area += cross;
            x += (a.x + b.x) * cross;
            y += (a.y + b.y) * cross;
        });
        return { x: x / (3 * area), y: y / (3 * area) };
    }

    /** Edges with unit outward normals. Polygons wind clockwise on screen. */
    function polygonEdges(polygon) {
        return polygon.map((p, i) => {
            const q = polygon[(i + 1) % polygon.length];
            const length = distance(p, q) || 1;
            const normal = { x: (q.y - p.y) / length, y: (p.x - q.x) / length };
            return { p, q, length, normal, limit: p.x * normal.x + p.y * normal.y, neighbour: p.edge };
        });
    }

    /** Smallest inside distance to the cell's edges, ignoring one neighbour. */
    function clearance(edges, point, ignored) {
        let best = Infinity;
        edges.forEach(e => {
            if (ignored !== undefined && e.neighbour === ignored) return;
            best = Math.min(best, e.limit - point.x * e.normal.x - point.y * e.normal.y);
        });
        return best;
    }

    function sampleBezier(points, steps = TRACK_STEPS) {
        return Array.from({ length: steps + 1 }, (_, i) => {
            const t = i / steps;
            let level = points;
            while (level.length > 1) {
                level = level.slice(1).map((p, k) => ({
                    x: level[k].x + (p.x - level[k].x) * t,
                    y: level[k].y + (p.y - level[k].y) * t
                }));
            }
            return level[0];
        });
    }

    // --- Cells --------------------------------------------------------------

    function insideConvex(edges, point) {
        return clearance(edges, point) >= 0;
    }

    /** Mitchell's best-candidate sampling: each new site is the loneliest of a few. */
    function scatterSites(options, outline, rng) {
        const [topLeft, , bottomRight] = outline;
        const width = bottomRight.x - topLeft.x, height = bottomRight.y - topLeft.y;
        const count = Math.round(width * height / (CELL_AREA * options.spacing ** 2));
        const sites = [];
        while (sites.length < count) {
            let best = null, bestGap = -1;
            for (let i = 0; i < CANDIDATES_PER_SITE; i++) {
                const point = { x: topLeft.x + rng() * width, y: topLeft.y + rng() * height };
                const gap = sites.reduce((min, s) => Math.min(min, distance(s, point)), Infinity);
                if (gap > bestGap) { best = point; bestGap = gap; }
            }
            sites.push(best);
        }
        return sites;
    }

    /** Voronoi cells by half-plane clipping. */
    function voronoiCells(sites, outline) {
        return sites.map((site, i) => {
            let polygon = outline.map(p => ({ ...p, edge: OUTSIDE }));
            let reach = Math.max(...polygon.map(p => distance(p, site)));
            sites.forEach((other, j) => {
                const gap = distance(site, other);
                if (j === i || gap / 2 > reach) return;
                const normal = { x: (other.x - site.x) / gap, y: (other.y - site.y) / gap };
                const limit = site.x * normal.x + site.y * normal.y + gap / 2;
                polygon = clipHalfPlane(polygon, normal, limit, j);
                reach = Math.max(...polygon.map(p => distance(p, site)));
            });
            return polygon;
        });
    }

    function buildCells(options, outline, rng) {
        let polygons = voronoiCells(scatterSites(options, outline, rng), outline);
        for (let step = 0; step < RELAX_STEPS; step++) {
            polygons = voronoiCells(polygons.map(centroid), outline);
        }
        return polygons.map((polygon, id) => ({
            id,
            edges: polygonEdges(polygon),
            center: centroid(polygon),
            isOpen: false, // True once the cell belongs to the maze
            links: []      // { to, door, normal, track } per open side
        }));
    }

    // --- Topology -----------------------------------------------------------

    /** Every shared edge wide enough to hold a path plus hedge on both sides. */
    function findDoors(cells, usable, need) {
        const doors = cells.map(() => []);
        cells.forEach(cell => {
            if (!usable[cell.id]) return;
            cell.edges.forEach(edge => {
                const other = cells[edge.neighbour];
                if (!other || other.id < cell.id || !usable[other.id]) return;
                const door = midpoint(edge.p, edge.q);
                const room = Math.min(
                    clearance(cell.edges, door, other.id),
                    clearance(other.edges, door, cell.id)
                );
                if (room < need) return;
                const { x, y } = edge.normal;
                doors[cell.id].push({ to: other.id, door, normal: { x, y } });
                doors[other.id].push({ to: cell.id, door, normal: { x: -x, y: -y } });
            });
        });
        return doors;
    }

    /** Hop counts from `start`; unreachable cells are absent. */
    function walk(start, linksOf) {
        const hops = new Map([[start, 0]]);
        const queue = [start];
        for (let i = 0; i < queue.length; i++) {
            linksOf(queue[i]).forEach(({ to }) => {
                if (to === OUTSIDE || hops.has(to)) return;
                hops.set(to, hops.get(queue[i]) + 1);
                queue.push(to);
            });
        }
        return hops;
    }

    function largestRegion(cells, doors) {
        const seen = new Set();
        let best = [];
        cells.forEach(({ id }) => {
            if (seen.has(id)) return;
            const region = [...walk(id, i => doors[i]).keys()];
            region.forEach(i => seen.add(i));
            if (region.length > best.length) best = region;
        });
        return best;
    }

    function carve(cells, doors, options, rng) {
        const region = largestRegion(cells, doors);
        const connect = (from, door) => {
            const back = doors[door.to].find(d => d.to === from);
            cells[from].links.push({ ...door });
            cells[door.to].links.push({ ...back });
        };
        const start = region[Math.floor(rng() * region.length)];
        const active = [{ id: start, heading: null }];
        cells[start].isOpen = true;

        while (active.length) {
            const index = rng() < BRANCH_CHANCE ? Math.floor(rng() * active.length) : active.length - 1;
            const { id, heading } = active[index];
            let best = null, bestScore = -Infinity;
            doors[id].forEach(door => {
                if (cells[door.to].isOpen) return;
                const flow = heading ? heading.x * door.normal.x + heading.y * door.normal.y : 0;
                const score = rng() + SMOOTH_TURN_BIAS * flow;
                if (score > bestScore) { best = door; bestScore = score; }
            });
            if (!best) { active.splice(index, 1); continue; }
            connect(id, best);
            cells[best.to].isOpen = true;
            active.push({ id: best.to, heading: best.normal });
        }

        region.forEach(id => doors[id].forEach(door => {
            const isLinked = cells[id].links.some(l => l.to === door.to);
            if (door.to > id && !isLinked && rng() < options.loopChance) connect(id, door);
        }));
    }

    /** Best opening through the outer boundary, or null when none is wide enough. */
    function outerDoor(cell, need) {
        let best = null, bestRoom = need;
        cell.edges.forEach(edge => {
            if (edge.neighbour !== OUTSIDE) return;
            const door = midpoint(edge.p, edge.q);
            // A corner cell must also stay clear of its other outer side
            const room = clearance(cell.edges.filter(e => e !== edge), door);
            if (room >= bestRoom) {
                bestRoom = room;
                best = { to: OUTSIDE, door, normal: { x: edge.normal.x, y: edge.normal.y } };
            }
        });
        return best;
    }

    /** Open the two boundary cells that are farthest apart on foot. */
    function openEnds(cells, need) {
        const gates = cells.filter(c => c.isOpen)
            .map(c => ({ id: c.id, door: outerDoor(c, need) }))
            .filter(g => g.door);
        let best = null;
        gates.forEach((from, i) => {
            const hops = walk(from.id, id => cells[id].links);
            gates.slice(i + 1).forEach(to => {
                const length = hops.get(to.id);
                if (!best || length > best.length) best = { from, to, length };
            });
        });
        if (!best) throw new Error('OrganicMaze: canvas is too small for this spacing');
        cells[best.from.id].links.push(best.from.door);
        cells[best.to.id].links.push(best.to.door);
        return { entrance: best.from.id, exit: best.to.id };
    }

    // --- Tracks -------------------------------------------------------------

    /** Point straight in from the door, pulled back until it is clear. */
    function controlPoint(cell, link, need, spacing) {
        for (let reach = CONTROL_REACH * spacing; reach > 1; reach *= 0.7) {
            const point = along(link.door, link.normal, -reach);
            if (clearance(cell.edges, point, link.to) >= need) return point;
        }
        return link.door;
    }

    /**
     * Give each link a `track`: points from its door to the cell's anchor.
     * The straightest pair of doors shares one flowing curve and other doors
     * branch from its middle.
     */
    function layTracks(cell, need, spacing, rng) {
        const { links } = cell;
        const controls = links.map(link => controlPoint(cell, link, need, spacing));
        cell.anchor = links.length === 1 ? deadEnd(cell, need, spacing, rng) : cell.center;
        cell.isBend = false;

        const pair = straightestPair(links);
        if (pair) {
            const [a, b] = pair;
            const curve = sampleBezier([links[a].door, controls[a], controls[b], links[b].door], TRACK_STEPS * 2);
            const middle = curve[TRACK_STEPS];
            // Branches need a clear anchor; a lone pair is clear by construction
            if (links.length === 2 || clearance(cell.edges, middle) >= need) {
                links[a].track = curve.slice(0, TRACK_STEPS + 1);
                links[b].track = curve.slice(TRACK_STEPS).reverse();
                cell.anchor = middle;
                cell.isBend = true;
            }
        }
        links.forEach((link, i) => {
            link.track = link.track || sampleBezier([link.door, controls[i], cell.anchor]);
        });
    }

    /** Indexes of the two doors that face each other most, or null. */
    function straightestPair(links) {
        let best = null, bestDot = Infinity;
        links.forEach((a, i) => links.slice(i + 1).forEach((b, k) => {
            const dot = a.normal.x * b.normal.x + a.normal.y * b.normal.y;
            if (dot < bestDot) { bestDot = dot; best = [i, i + 1 + k]; }
        }));
        return best;
    }

    /** Cell centre nudged sideways, so a dead end curls instead of stopping flat. */
    function deadEnd(cell, need, spacing, rng) {
        const { normal } = cell.links[0];
        const side = rng() < 0.5 ? -1 : 1;
        const sideways = { x: -normal.y * side, y: normal.x * side };
        for (let sway = DEAD_END_SWAY * spacing; sway > 1; sway *= 0.7) {
            const point = along(cell.center, sideways, sway);
            if (clearance(cell.edges, point) >= need) return point;
        }
        return cell.center;
    }

    // --- Walls --------------------------------------------------------------

    /**
     * The hedge skeleton: cell corners joined by every edge without a door.
     * Vines grow along this graph.
     */
    function buildWalls(cells, spacing) {
        const vertices = [];
        const vertexAt = point => {
            const found = vertices.findIndex(v => distance(v, point) < VERTEX_MERGE * spacing);
            return found >= 0 ? found : vertices.push({ x: point.x, y: point.y }) - 1;
        };
        const edges = [];
        cells.forEach(cell => cell.edges.forEach(edge => {
            if (edge.neighbour !== OUTSIDE && edge.neighbour < cell.id) return;
            const isGate = cell.links.some(l => l.to === edge.neighbour
                && (l.to !== OUTSIDE || distance(l.door, midpoint(edge.p, edge.q)) < 1));
            if (isGate) return;
            const a = vertexAt(edge.p), b = vertexAt(edge.q);
            if (a !== b) edges.push({ a, b });
        }));
        return { vertices, edges };
    }

    // --- Public API ---------------------------------------------------------

    /**
     * @param {Object} overrides - Any of DEFAULTS
     * @returns {Object} maze: cells, walls, entrance, exit, solution and sizes
     * @throws {Error} when the canvas cannot hold a maze at this spacing
     */
    function generate(overrides = {}) {
        const options = { ...DEFAULTS, ...overrides };
        const { spacing } = options;
        if (!(spacing > 0) || Math.min(options.width, options.height) < spacing * 4) {
            throw new Error('OrganicMaze: canvas is too small for this spacing');
        }
        const rng = createRng(options.seed);
        const pathRadius = PATH_RADIUS * spacing;
        const halfHedge = HALF_HEDGE * spacing;
        const need = pathRadius + halfHedge;

        const cells = buildCells(options, outlinePoints(options), rng);
        const usable = cells.map(c => clearance(c.edges, c.center) >= need);
        carve(cells, findDoors(cells, usable, need), options, rng);
        const { entrance, exit } = openEnds(cells, need);

        cells.filter(c => c.isOpen).forEach(cell => layTracks(cell, need, spacing, rng));

        const maze = {
            ...options, cells, entrance, exit, pathRadius, halfHedge,
            hubRadius: pathRadius * HUB_SCALE,
            walls: buildWalls(cells, spacing)
        };
        maze.solution = findRoute(maze, entrance, exit);
        return maze;
    }

    /** Shortest list of cell ids from one cell to another, inclusive. */
    function findRoute(maze, from, to) {
        const hops = walk(to, id => maze.cells[id].links);
        if (!hops.has(from)) return null;
        const route = [from];
        while (route[route.length - 1] !== to) {
            const here = route[route.length - 1];
            route.push(maze.cells[here].links.find(l => hops.get(l.to) === hops.get(here) - 1).to);
        }
        return route;
    }

    /** The gate link of the entrance or exit cell. */
    function gateLink(maze, id) {
        return maze.cells[id].links.find(l => l.to === OUTSIDE);
    }

    /** Middle of a gate, where its path ends in the outer hedge. */
    function gateEnd(maze, id) {
        const { door, normal } = gateLink(maze, id);
        return along(door, normal, GATE_REACH * maze.spacing);
    }

    /** Smooth polyline that follows `route` in from the entrance gate, and out at the exit. */
    function routePoints(maze, route) {
        const points = [...gateLink(maze, maze.entrance).track];
        for (let i = 1; i < route.length; i++) {
            const leave = maze.cells[route[i - 1]].links.find(l => l.to === route[i]);
            const enter = maze.cells[route[i]].links.find(l => l.to === route[i - 1]);
            points.push(...[...leave.track].reverse(), ...enter.track);
        }
        if (route[route.length - 1] === maze.exit) {
            points.push(...[...gateLink(maze, maze.exit).track].reverse());
        }
        return points;
    }

    /** Id of the open cell whose territory holds the point, or null. */
    function cellAt(maze, point) {
        const cell = maze.cells.find(c => c.isOpen && insideConvex(c.edges, point));
        return cell ? cell.id : null;
    }

    /**
     * The spacing nearest to the one wanted that suits a sheet: small enough to
     * hold a maze, and large enough that a huge screen does not draw for seconds.
     */
    function fitSpacing({ width, height }, wanted) {
        const least = Math.sqrt(width * height / (CELL_AREA * MOST_CELLS));
        return Math.min(Math.max(wanted, least), Math.min(width, height) / LEAST_ACROSS);
    }

    return {
        DEFAULTS, OUTSIDE, generate, fitSpacing, createRng, findRoute, routePoints, gateLink, gateEnd,
        cellAt, outlinePoints, GATE_RADIUS, insideConvex, polygonEdges, distance, along, midpoint
    };
})();

if (typeof module !== 'undefined') module.exports = OrganicMaze;
