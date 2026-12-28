# Chapter 8: Hedge Maze

`index.html`, the front page, draws hedge mazes with curving paths, printed like a woodcut coloured by hand: black line over flat, muted tints. It has no grid. Everything is SVG generated in code, except the bee (`assets/images/bee.svg`), a traced woodcut with drawn legs.

## Data flow

```
seed -> sites -> Voronoi cells -> doors -> spanning tree -> path curves      js/organic-maze.js
                       |
                       +-> closed cell sides -> vines -> ivy, flowers        js/hedge-flora.js
                                                                 |
                                        plant drawings (js/woodcut.js) -> SVG string   js/hedge-renderer.js
                                                                 |
                                                           page controls     js/organic-ui.js
```

## Ideas taken from the research

The starting point is [Non-overlapping Floral Patterns](https://www.media.mit.edu/projects/non-overlapping-floral-patterns/overview/) by Lingdong Huang.

- **Territories.** Each point owns a Voronoi cell. Here a cell holds a piece of path.
- **Vines on cell edges.** A side with no door is hedge, so vines grow there without crossing a path.
- **Gentle turns.** Vines take the straightest way on, and start a new branch when a turn is too sharp.
- **Flowers at vine tips.**

## Why paths never break through a hedge

Cells are convex. A path is a Bezier curve whose control points keep a minimum distance from every closed side. A Bezier stays inside the hull of its control points, so the whole curve keeps that distance. No collision pass is needed, and `test/organic-maze.test.js` checks it.

## Printing order

Dark leaves, mid-green leaves, ivy, tendrils, vines, the border, a loose cover of mixed leaves, buds, flowers, then the gates: a sun at the entrance and a moon at the exit. The sheet is transparent, and paths are the space left between the plants. Nothing sits behind the hedge, so vines and leaves alone must close every wall. A plait with roses on its corners is the frame.

`js/twine.js` winds the stems: two for each vine, three for the border. Strands are printed flat, then again in passes. Each pass goes over one strand and ends under the next, so printing them in order makes the weave. No overlap is computed. The cover of leaves bunches and thins out along each vine, which leaves part of the winding in view.

All colours live in `COLORS` in `js/woodcut.js`. A list of tints is dealt out in turn, one per plant.

## The trail

The player is a bee, and the buds it passes open into blue flowers. Blue means the trail, so no other flower is blue.

- **Buds** line both sides of every path. Each one belongs to a step from one cell to the next. `HedgeFlora.budsAlong` lists the buds of a route. A second pass adds buds where a path would have none in view.
- **Blooms** cover their buds on a layer above the art. They open in the bee's wake, and fold when the player turns back.
- **The bee** (`js/bee.js`) flies along the paths to the player's cell, faster when it has fallen behind. It hovers at rest.
- **Layers.** The art, the blooms and the bee are composited apart (`will-change`). Without this, Safari redraws every leaf in each frame.
- **Reduced motion.** With that setting on, flowers open and the bee moves at once, without animation.

## The page

The page is one sheet of paper, and the maze is a woodcut printed on it. The look follows the myalchemy project: ink on paper, and one red ink that marks what is chosen. `css/organic.css` stands alone, without `maze.css`.

- **The frame** is an Oxford frame: a thick rule, a thin rule and an ornament in each corner.
- **A new maze** is printed in place. A curtain of blank paper sweeps over the old print, the page builds the next one behind it, and the curtain sweeps off. It moves by `transform` alone, so the maze is never repainted.
- **Room.** The header and footer have fixed heights. The maze takes all the rest, and nothing can move or resize it.
- **Controls** are woodcut icons over words (`assets/images/icons/`). Nothing is underlined or boxed. A chosen item is red, upright and in full colour, and the rest are small, sloped and pale. The lantern is lit while the solution shows.
- **Results** print in the footer. Five buds stand for the rating, and one opens for each flower earned.
- **Addresses.** Hedge mazes are at `index.html` and classic mazes at `classic.html`.
- **Offline.** The page loads `js/pwa-manager.js`, as the classic page does. A first visit to either page caches both.

## Decisions

| Decision | Reason | Cost |
|---|---|---|
| Separate page | `PathManager` and `HardModeManager` assume rows, columns and four walls | Darkness, tilt and PDF sheets are missing here |
| Scoring rules in `js/maze-score.js` | Both modes rate a path the same way | Each mode has its own timer display. `js/run-tracker.js` runs this one |
| Results print below the maze | The finished maze stays in view, and nothing moves | Two short lines are all the room there is |
| The page has its own style | It is a printed sheet, and the classic mode is a notebook | The two pages share scripts, but no stylesheet |
| Rectangular outline, no rooms | Denser and more maze-like | |
| Whole maze is visible on page load | A core rule for both modes, so home screen apps render correctly. The page is exactly as tall as the window | Controls share one line above and one to three below |
| Mode switch is two links | Works without scripts, with the back button and in new tabs. `js/mode-switch.js` adds the seed and difficulty | Switching reloads the page, and a seed draws an unrelated maze in each mode |
| Renderer returns a string | The page, downloads and tests share one output | Files are 1 to 2 MB |
| Page shows the art as one image | On hard, painting took over 4 s as page elements and about 0.3 s as an image | Printed plants cannot be animated. Blooms and the bee are layers on top |
| Sheet takes the shape of the window, as in the classic mode | The maze fills the screen, and spacing is in screen pixels | A seed gives different mazes in windows of different shapes |
| Spacing drops only from 60 to 42 between easy and hard | Every plant scales with it, and detail is lost below about 40 | Hard mazes on phones hold about 115 cells |
| Bee has one size on screen | It must be easy to find on hard | |

## Tests

```bash
node --test test/*.test.js
```
