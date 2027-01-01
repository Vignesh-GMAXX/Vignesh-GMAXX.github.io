# Portfolio of Govindu Vignesh

The site at https://vignesh-gmaxx.github.io: projects in RTL design, functional verification, computer architecture and circuit design.

## What is here

- `index.html`, `projects/`, `experience/`, `resume/`, `404.html`: the pages, served by GitHub Pages as they are
- `assets/`: images, two stylesheets and a few scripts without dependencies
  - `motion.js` runs the scroll scenes; with reduced motion switched on, everything stands still
  - `chip.js` draws the RV32I chip in 3-D with WebGL 2, from the wires of its layout in `chip-data.js`
  - `home.js` directs the scenes of the home page
  - `trace.js` draws the waveforms from simulation data stored in the pages
  - `demos.js` runs the interactive models on the project pages
  - `site.js` handles the menu, the themes and enlarging images

## Changing it

The pages are generated, so edits made here are overwritten. The source is in `src/`, next to `build.py`. Both are kept locally and are not in this repository.

```
python build.py --serve    # build, then open the site at http://localhost:8000
python build.py --check    # build, then check every internal link, anchor and image
```

`build.py` needs only Python and starts with a short guide to the source.
