# Chapter 8: Hedge Maze

`organic.html` draws hedge mazes with curving paths, printed like a woodcut coloured by hand: black line over flat, muted tints. It has no grid. Everything is SVG generated in code.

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

Dark leaves, mid-green leaves, ivy, tendrils, vines, the border, a loose cover of mixed leaves, flowers, then the gates: a sun at the entrance and a moon at the exit. The sheet is transparent, and paths are the space left between the plants. Nothing sits behind the hedge, so vines and leaves alone must close every wall. A plait with roses on its corners is the frame.

`js/twine.js` winds the stems: two for each vine, three for the border. Strands are printed flat, then again in passes. Each pass goes over one strand and ends under the next, so printing them in order makes the weave. No overlap is computed. The cover of leaves bunches and thins out along each vine, which leaves part of the winding in view.

All colours live in `COLORS` in `js/woodcut.js`. A list of tints is dealt out in turn, one per plant.

## Decisions

| Decision | Reason | Cost |
|---|---|---|
| Separate page | `PathManager` and `HardModeManager` assume rows, columns and four walls | Darkness, tilt and PDF sheets are missing here |
| Scoring rules in `js/maze-score.js` | Both modes rate a path the same way | Each mode has its own timer display. `js/run-tracker.js` runs this one |
| Results open over the maze | Stars are always on screen, and nothing moves | The card hides the lower part of the finished maze |
| Rectangular outline, no rooms | Denser and more maze-like | |
| Whole maze is visible on page load | A core rule for both modes, so home screen apps render correctly. The mode switch adds no header height, and the hedge scales to the room below the header | Hedge mazes are small on short, wide screens |
| Mode switch is two links | Works without scripts, with the back button and in new tabs. `js/mode-switch.js` adds the seed and difficulty | Switching reloads the page, and a seed draws an unrelated maze in each mode |
| Renderer returns a string | The page, downloads and tests share one output | Files are 1 to 2 MB |
| Page shows the art as one image | On hard, painting took over 4 s as page elements and about 0.3 s as an image | Plants cannot be styled or animated from the page |
| Two fixed drawing sizes, scaled to fit | A seed gives the same maze in any window | Phones use a taller sheet, so their mazes differ from desktop ones |

## Tests

```bash
node --test test/*.test.js
```
