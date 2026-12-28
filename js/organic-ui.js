/**
 * Hedge Maze page: builds a maze from the controls and lets the player trace it.
 * Depends on OrganicMaze, HedgeFlora, Woodcut, HedgeRenderer and RunTracker.
 */
document.addEventListener('DOMContentLoaded', () => {
    const PRESET_SPACING = { easy: 46, medium: 34, hard: 26 };
    const DEFAULT_PRESET = 'medium';
    const MAX_SEED = 1000000;
    // Fixed drawing sizes, scaled to fit, so a seed gives the same maze in any window
    const WIDE_SHEET = { width: 900, height: 675 };
    const TALL_SHEET = { width: 400, height: 500 }; // For phones
    const TALL_SHEET_BELOW = 520;
    const MAX_DRAG_HOPS = 3;     // Fast drags may skip cells, but not solve the maze
    const MIN_KEY_ALIGNMENT = 0.35;
    const PNG_SCALE = 2;
    const DOWNLOAD_LIFETIME_MS = 10 * 60 * 1000;
    const ROUTE_COLOR = '#b3261e';
    const ROUTE_CASING = Woodcut.COLORS.cream;
    const SOLUTION_DASH = '1 2.2';   // In line widths
    const KEY_DIRECTIONS = {
        ArrowUp: { x: 0, y: -1 }, ArrowDown: { x: 0, y: 1 },
        ArrowLeft: { x: -1, y: 0 }, ArrowRight: { x: 1, y: 0 }
    };
    const START_MESSAGE = 'Find a path from the sun to the moon. Drag the red dot, or use the arrow keys.';
    const READY_MESSAGE = 'Sun to moon';
    const FINISH_MESSAGE = 'You found the way out!';
    const UNRATED_MESSAGE = 'You found the way out! Runs that show the solution earn no stars.';

    const byId = id => document.getElementById(id);
    const board = byId('hedge-maze'), art = byId('hedge-art'), routeLayer = byId('hedge-route');
    const seedInput = byId('seed'), status = byId('hedge-status'), solutionBtn = byId('solutionBtn');
    const presetButtons = [...document.querySelectorAll('.preset-btn')];

    let maze = null;
    let artwork = null;          // The drawing, as an SVG file
    let route = [];              // Cell ids from the entrance to the player
    let visited = new Set();     // Every cell reached in this run
    let isSolutionShown = false;
    let hasSeenSolution = false; // In this run
    const tracker = RunTracker.create(READY_MESSAGE);

    // --- URL state: #seed?preset=name ---------------------------------------

    function readHash() {
        const [seedText, query = ''] = window.location.hash.slice(1).split('?');
        const seed = parseInt(seedText, 10);
        const preset = new URLSearchParams(query).get('preset');
        return {
            seed: seed >= 0 ? seed : Math.floor(Math.random() * MAX_SEED),
            preset: Object.hasOwn(PRESET_SPACING, preset) ? preset : DEFAULT_PRESET
        };
    }

    const go = (seed, preset) => { window.location.hash = `${seed}?preset=${preset}`; };

    // --- Drawing ------------------------------------------------------------

    function build() {
        const { seed, preset } = readHash();
        const sheet = window.innerWidth < TALL_SHEET_BELOW ? TALL_SHEET : WIDE_SHEET;
        maze = OrganicMaze.generate({ ...sheet, seed, spacing: PRESET_SPACING[preset] });
        board.style.setProperty('--aspect', sheet.width / sheet.height);
        artwork = new Blob([HedgeRenderer.toSvg(maze, HedgeFlora.grow(maze))], { type: 'image/svg+xml' });
        // One image paints many times faster than thousands of page elements
        URL.revokeObjectURL(art.src);
        art.src = URL.createObjectURL(artwork);
        routeLayer.setAttribute('viewBox', `0 0 ${maze.width} ${maze.height}`);
        seedInput.value = seed;
        seedInput.style.width = `calc(${String(seed).length}ch + 1em)`;
        presetButtons.forEach(b => {
            const isActive = b.dataset.preset === preset;
            b.classList.toggle('active', isActive);
            b.setAttribute('aria-pressed', isActive);
        });
        isSolutionShown = false;
        restart();
    }

    /** Tell the stylesheet how much of the screen is used above the maze. */
    function measureHeader() {
        const top = board.getBoundingClientRect().top + window.scrollY;
        board.style.setProperty('--above', `${top}px`);
    }

    function restart() {
        route = [maze.entrance];
        visited = new Set(route);
        hasSeenSolution = isSolutionShown;
        tracker.reset();
        status.textContent = START_MESSAGE;
        drawRoute();
    }

    function drawRoute() {
        const trail = (cells, color, width, dash = 'none') =>
            `<path d="${HedgeRenderer.polyline(OrganicMaze.routePoints(maze, cells))}" fill="none" stroke="${color}"`
            + ` stroke-width="${width}" stroke-dasharray="${dash}" stroke-linecap="round" stroke-linejoin="round"/>`;
        const tip = OrganicMaze.routePoints(maze, route).at(-1);
        const width = maze.pathRadius * 0.7;
        const dash = SOLUTION_DASH.split(' ').map(length => length * width).join(' ');
        routeLayer.innerHTML = (isSolutionShown ? trail(maze.solution, ROUTE_COLOR, width * 0.6, dash) : '')
            + trail(route, ROUTE_CASING, width * 1.5) + trail(route, ROUTE_COLOR, width)
            + `<circle cx="${tip.x}" cy="${tip.y}" r="${width}" fill="${ROUTE_COLOR}" stroke="${ROUTE_CASING}" stroke-width="2"/>`;
        solutionBtn.textContent = isSolutionShown ? 'Hide solution' : 'Show solution';
        solutionBtn.setAttribute('aria-pressed', isSolutionShown);
    }

    // --- Moving -------------------------------------------------------------

    const isFinished = () => route[route.length - 1] === maze.exit;

    /** Follow a list of neighbouring cells, and end the run at the exit. */
    function move(cells) {
        tracker.start();
        cells.forEach(stepTo);
        drawRoute();
        if (!isFinished()) return;
        const stars = tracker.finish(visited.size, maze.solution.length, !hasSeenSolution);
        status.textContent = hasSeenSolution ? UNRATED_MESSAGE : `${FINISH_MESSAGE} ${stars} of 5 stars.`;
    }

    /** Extend the route to a cell, or rewind to it when already visited. */
    function stepTo(id) {
        const visitedAt = route.indexOf(id);
        if (visitedAt >= 0) route.length = visitedAt + 1;
        else route.push(id);
        visited.add(id);
    }

    function dragTo(event) {
        const box = board.getBoundingClientRect();
        const id = OrganicMaze.cellAt(maze, {
            x: (event.clientX - box.left) * maze.width / box.width,
            y: (event.clientY - box.top) * maze.height / box.height
        });
        const here = route[route.length - 1];
        if (id === null || id === here || isFinished()) return;
        const visitedAt = route.indexOf(id);
        const steps = visitedAt >= 0 ? [here, id] : OrganicMaze.findRoute(maze, here, id);
        if (steps.length - 1 > MAX_DRAG_HOPS) return;
        move(steps.slice(1));
    }

    /** Take the opening that points closest to the arrow key's direction. */
    function handleKey(event) {
        const direction = KEY_DIRECTIONS[event.key];
        if (!direction || event.target === seedInput) return;
        event.preventDefault();
        if (isFinished()) return;
        const cell = maze.cells[route[route.length - 1]];
        let best = null, bestAlignment = MIN_KEY_ALIGNMENT;
        cell.links.filter(l => l.to !== OrganicMaze.OUTSIDE).forEach(link => {
            const next = maze.cells[link.to].anchor;
            const dx = next.x - cell.anchor.x, dy = next.y - cell.anchor.y;
            const alignment = (dx * direction.x + dy * direction.y) / Math.hypot(dx, dy);
            if (alignment > bestAlignment) { best = link.to; bestAlignment = alignment; }
        });
        if (best === null) return;
        move([best]);
    }

    // --- Saving -------------------------------------------------------------

    function save(blob, extension) {
        const link = document.createElement('a');
        link.href = URL.createObjectURL(blob);
        link.download = `hedge-maze_${maze.seed}.${extension}`;
        link.click();
        // A save dialog may stay open for a while, and still needs the file
        setTimeout(() => URL.revokeObjectURL(link.href), DOWNLOAD_LIFETIME_MS);
    }

    async function savePng() {
        await art.decode();
        const canvas = document.createElement('canvas');
        canvas.width = maze.width * PNG_SCALE;
        canvas.height = maze.height * PNG_SCALE;
        canvas.getContext('2d').drawImage(art, 0, 0, canvas.width, canvas.height);
        canvas.toBlob(blob => save(blob, 'png'));
    }

    // --- Events -------------------------------------------------------------

    board.addEventListener('pointerdown', event => {
        board.setPointerCapture(event.pointerId);
        dragTo(event);
    });
    board.addEventListener('pointermove', event => { if (event.buttons) dragTo(event); });
    document.addEventListener('keydown', handleKey);
    window.addEventListener('hashchange', build);
    // Also runs when the web font arrives and changes the header's height
    new ResizeObserver(measureHeader).observe(document.querySelector('header'));

    ['generateBtn', 'newMazeBtn'].forEach(id => byId(id).addEventListener('click', () =>
        go(Math.floor(Math.random() * MAX_SEED), readHash().preset)));
    ['resetPathBtn', 'tryAgainBtn'].forEach(id => byId(id).addEventListener('click', restart));
    seedInput.addEventListener('change', () => {
        const seed = parseInt(seedInput.value, 10);
        if (seed >= 0) go(seed, readHash().preset);
        else seedInput.value = maze.seed;
    });
    presetButtons.forEach(b => b.addEventListener('click', () => go(maze.seed, b.dataset.preset)));
    solutionBtn.addEventListener('click', () => {
        isSolutionShown = !isSolutionShown;
        // Looking after the finish leaves the rating alone
        if (isSolutionShown && !isFinished()) hasSeenSolution = true;
        drawRoute();
    });
    byId('downloadBtn').addEventListener('click', () => save(artwork, 'svg'));
    byId('downloadPngBtn').addEventListener('click', savePng);

    // Pin a random first maze to the URL so that reload and sharing keep it
    const { seed, preset } = readHash();
    window.history.replaceState(null, '', `#${seed}?preset=${preset}`);
    build();
});
