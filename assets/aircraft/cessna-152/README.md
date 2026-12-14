# Cessna 152 model asset placement

The simulator's model loader expects these four binary files in this exact folder:

`assets/aircraft/cessna-152/`

- `model.obj.gz.part-1`
- `model.obj.gz.part-2`
- `model.obj.gz.part-3`
- `model.obj.gz.part-4`

Use the four part files from the accompanying `cessna-152-model-package.zip`.
Keep every filename unchanged. They are ordered fragments of one gzip-compressed OBJ
file; do not extract, rename, or edit an individual part.

Once all four files are present, reload `flight-sim.html`. The browser loader joins
the fragments, decompresses the model, and builds its materials and animated propeller.

The supplied Blender file is not used by the browser. The supplied OBJ contains model
geometry and material assignments, but no separate image texture maps. The interactive
cockpit glazing, instruments, yokes, switches and some lights are built by the runtime.
