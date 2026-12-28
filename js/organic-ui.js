/**
 * Hedge Maze page: builds a maze from the controls and lets the player trace it.
 * Depends on OrganicMaze, HedgeFlora, Woodcut, HedgeRenderer, Bee and RunTracker.
 */
document.addEventListener('DOMContentLoaded', () => {
    // In screen pixels. Every plant scales with it, so small values hide the detail
    const PRESET_SPACING = { easy: 60, medium: 50, hard: 42 };
    const DEFAULT_PRESET = 'medium';
    const MAX_SEED = 1000000;
    const MAX_DRAG_HOPS = 3;     // Fast drags may skip cells, but not solve the maze
    const MIN_KEY_ALIGNMENT = 0.35;
    const PNG_SCALE = 2;
    const SVG_NAMESPACE = 'http://www.w3.org/2000/svg';
    const DOWNLOAD_LIFETIME_MS = 10 * 60 * 1000;
    const BEE_REACH = 19;            // Half its wingspan, in screen pixels at every difficulty
    const BEE_LIMITS = [0.28, 0.46]; // Of that reach, in spacings, for unusually wide or narrow paths
    const BLOOM_WAKE_MS = 45;        // Between flowers opening behind the bee
    const BLOOM_WAKE_LIMIT_MS = 450;
    const FOLD_MS = 200;
    const DIGIT_WIDTH = 0.64;        // Of the widest digit in the page's font, in ems
    const SOLUTION_WIDTH = 0.42;     // Of the path's half width
    const SOLUTION_DASH = [1, 2.2];  // In line widths
    const CURTAIN = {
        close: { transform: ['translateX(calc(-100% - 6rem))', 'none'] },
        open: { transform: ['none', 'translateX(calc(100% + 6rem))'] },
        timing: { easing: 'ease-in-out', fill: 'forwards' },
        closeMs: 320,
        openMs: 620
    };
    const KEY_DIRECTIONS = {
        ArrowUp: { x: 0, y: -1 }, ArrowDown: { x: 0, y: 1 },
        ArrowLeft: { x: -1, y: 0 }, ArrowRight: { x: 1, y: 0 }
    };
    const START_MESSAGE = window.matchMedia('(pointer: coarse)').matches
        ? 'Drag the bee from the sun to the moon.'
        : 'Drag the bee from the sun to the moon, or use the arrow keys.';
    const FINISH_MESSAGE = 'You found the way out.';
    const UNRATED_MESSAGE = 'You found the way out, with help.';

    const byId = id => document.getElementById(id);
    const board = byId('hedge-maze'), art = byId('hedge-art'), curtain = byId('hedge-curtain'), routeLayer = byId('hedge-route');
    const bloomLayer = byId('hedge-blooms'), solutionLine = byId('hedge-solution'), beeLayer = byId('hedge-bee-layer');
    const seedInput = byId('seed'), status = byId('hedge-status'), solutionBtn = byId('solutionBtn');
    const presetButtons = [...document.querySelectorAll('.preset-btn')];

    let maze = null;
    let flora = null;
    const blooms = new Map();     // Open flowers on the page, by bud
    let artwork = null;          // The drawing, as an SVG file
    let route = [];              // Cell ids from the entrance to the player
    let visited = new Set();     // Every cell reached in this run
    let isSolutionShown = false;
    let hasSeenSolution = false; // In this run
    let prints = 0;              // Asked for so far
    let covering = null;         // Settles once the curtain hides the old print
    const prefersStillness = window.matchMedia('(prefers-reduced-motion: reduce)');
    const tracker = RunTracker.create();
    const bee = Bee.create(byId('hedge-bee'), prefersStillness);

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
        seedInput.value = seed;
        seedInput.style.width = `${String(seed).length * DIGIT_WIDTH}em`;
        const sheet = measureRoom();
        maze = OrganicMaze.generate({ ...sheet, seed, spacing: OrganicMaze.fitSpacing(sheet, PRESET_SPACING[preset]) });
        board.style.setProperty('--aspect', sheet.width / sheet.height);
        flora = HedgeFlora.grow(maze);
        artwork = new Blob([HedgeRenderer.toSvg(maze, flora)], { type: 'image/svg+xml' });
        // One image paints many times faster than thousands of page elements
        URL.revokeObjectURL(art.src);
        art.src = URL.createObjectURL(artwork);
        bloomLayer.replaceChildren();
        blooms.clear();
        [routeLayer, beeLayer].forEach(layer => layer.setAttribute('viewBox', `0 0 ${maze.width} ${maze.height}`));
        presetButtons.forEach(b => {
            const isActive = b.dataset.preset === preset;
            b.classList.toggle('active', isActive);
            b.setAttribute('aria-pressed', isActive);
        });
        isSolutionShown = false;
        restart();
    }

    /** Size of the largest maze that fits on the sheet. */
    function measureRoom() {
        const { clientWidth: width, clientHeight: height } = board.parentElement;
        return { width, height };
    }

    /**
     * Print the maze named in the URL. A curtain of paper sweeps over the old
     * print, and then off the new one. Only the last of several quick changes prints.
     */
    async function print() {
        const turn = ++prints;
        covering ??= curtain.animate(CURTAIN.close, { ...CURTAIN.timing, duration: maze && !prefersStillness.matches ? CURTAIN.closeMs : 0 }).finished;
        await covering;
        if (turn !== prints) return;
        build();
        await art.decode().catch(() => {});
        if (turn !== prints) return;
        covering = null;
        curtain.animate(CURTAIN.open, { ...CURTAIN.timing, duration: prefersStillness.matches ? 0 : CURTAIN.openMs });
    }

    function restart() {
        route = [maze.entrance];
        visited = new Set(route);
        hasSeenSolution = isSolutionShown;
        tracker.reset();
        status.textContent = START_MESSAGE;
        byId('run-rating').textContent = '';
        const trail = OrganicMaze.routePoints(maze, route);
        const beeReach = Math.min(Math.max(BEE_REACH, BEE_LIMITS[0] * maze.spacing), BEE_LIMITS[1] * maze.spacing);
        drawBlooms(trail[0]);
        bee.settle(trail, maze, beeReach / HedgeRenderer.PLANT_UNITS);
        drawSolution();
    }

    /** Open the buds beside the route in the bee's wake, and fold those it has left. */
    function drawBlooms(start) {
        const open = new Set(HedgeFlora.budsAlong(maze, flora.buds, route));
        blooms.forEach((flower, bud) => {
            if (open.has(bud)) return;
            blooms.delete(bud);
            if (prefersStillness.matches) flower.remove();
            else flower.animate({ transform: 'rotate(-70deg) scale(0)' }, FOLD_MS).onfinish = () => flower.remove();
        });
        [...open].filter(bud => !blooms.has(bud))
            .sort((a, b) => OrganicMaze.distance(a, start) - OrganicMaze.distance(b, start))
            .forEach((bud, i) => {
                const flower = document.createElementNS(SVG_NAMESPACE, 'g');
                flower.innerHTML = HedgeRenderer.bloom(bud, flora.buds.indexOf(bud));
                flower.classList.add('bloom');
                flower.style.transformOrigin = `${bud.x}px ${bud.y}px`;
                flower.style.animationDelay = `${Math.min(i * BLOOM_WAKE_MS, BLOOM_WAKE_LIMIT_MS)}ms`;
                bloomLayer.append(flower);
                blooms.set(bud, flower);
            });
    }

    function drawSolution() {
        const width = maze.pathRadius * SOLUTION_WIDTH;
        solutionLine.setAttribute('d', isSolutionShown ? HedgeRenderer.polyline(OrganicMaze.routePoints(maze, maze.solution)) : '');
        solutionLine.setAttribute('stroke-width', width);
        solutionLine.setAttribute('stroke-dasharray', SOLUTION_DASH.map(length => length * width).join(' '));
        solutionBtn.setAttribute('aria-pressed', isSolutionShown);
    }

    // --- Moving -------------------------------------------------------------

    const isFinished = () => route[route.length - 1] === maze.exit;

    /** Follow a list of neighbouring cells, and end the run at the exit. */
    function move(cells) {
        tracker.start();
        const start = OrganicMaze.routePoints(maze, route).at(-1);
        cells.forEach(stepTo);
        drawBlooms(start);
        bee.follow(OrganicMaze.routePoints(maze, route));
        if (!isFinished()) return;
        const flowers = tracker.finish(visited.size, maze.solution.length, !hasSeenSolution);
        status.textContent = hasSeenSolution ? UNRATED_MESSAGE : FINISH_MESSAGE;
        byId('run-rating').textContent = hasSeenSolution ? '' : `${flowers} of 5 flowers.`;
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
    window.addEventListener('hashchange', print);

    byId('newMazeBtn').addEventListener('click', () => go(Math.floor(Math.random() * MAX_SEED), readHash().preset));
    byId('resetPathBtn').addEventListener('click', restart);
    const fitNumber = () => { seedInput.style.width = `${Math.max(1, seedInput.value.length) * DIGIT_WIDTH}em`; };
    seedInput.addEventListener('input', fitNumber);
    seedInput.addEventListener('change', () => {
        const seed = parseInt(seedInput.value, 10);
        if (seed >= 0) go(seed, readHash().preset);
        else { seedInput.value = maze.seed; fitNumber(); }
    });
    presetButtons.forEach(b => b.addEventListener('click', () => go(maze.seed, b.dataset.preset)));
    solutionBtn.addEventListener('click', () => {
        isSolutionShown = !isSolutionShown;
        // Looking after the finish leaves the rating alone
        if (isSolutionShown && !isFinished()) hasSeenSolution = true;
        drawSolution();
    });
    byId('downloadBtn').addEventListener('click', () => save(artwork, 'svg'));
    byId('downloadPngBtn').addEventListener('click', savePng);

    byId('hedge-drawings').innerHTML = HedgeRenderer.bloomSymbols();
    document.querySelectorAll('.award').forEach((flower, i) => {
        flower.innerHTML = `<g class="award-bud">${Woodcut.BUD}</g><g class="award-bloom">${Woodcut.BLOOMS[i % Woodcut.BLOOMS.length]}</g>`;
    });

    // Pin a random first maze to the URL so that reload and sharing keep it
    const { seed, preset } = readHash();
    window.history.replaceState(null, '', `#${seed}?preset=${preset}`);
    print();
});
