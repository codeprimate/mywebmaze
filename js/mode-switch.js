/**
 * Links between maze modes, carrying the seed and difficulty to the other page.
 * Without this script the links still work, and open a random maze.
 */
document.addEventListener('DOMContentLoaded', () => {
    const seedInput = document.getElementById('seed');

    function carryMaze(event) {
        const seed = parseInt(seedInput.value, 10);
        const preset = document.querySelector('.preset-btn.active')?.dataset.preset;
        const hash = seed >= 0 ? `${seed}${preset ? `?preset=${preset}` : ''}` : '';
        event.currentTarget.hash = hash;
    }

    // Pointer down covers new tabs and copied links. Click covers the keyboard.
    document.querySelectorAll('.mode-switch a:not([aria-current])').forEach(link =>
        ['pointerdown', 'click'].forEach(type => link.addEventListener(type, carryMaze)));
});
