# Replacing a figure model

The four friends ship as hand-authored, parameterised sculpts in
`src/client/three/figures.ts` (`FRIENDS.friend1` … `FRIENDS.friend4`). They were
tuned by eye from the four reference photos. No photo is stored anywhere in this
project.

To swap in a finished 3D model for any piece (`friend1`, `friend2`, `friend3`,
`friend4`, `teapot` or `rook`):

1. Export the model as a single binary glTF file (`.glb`). It should be Y-up,
   face +Z, and have its feet at the bottom. The game scales it to the standard
   figure height. It also stands it on that piece's engraved ceramic base, so
   the colour and symbol stay the same.
2. Copy the file into this folder, for example `assets/figures/friend1.glb`.
   File names may contain only letters, digits, `.`, `-` and `_`.
3. List it in `assets/figures/manifest.json`:

   ```json
   { "friend1": "friend1.glb" }
   ```

4. Reload the page. No rebuild is needed. The server serves this folder at
   `/figures/` and allows only `manifest.json` and `.glb` files.

Any piece missing from the manifest keeps its built-in sculpt. To tweak a
built-in sculpt instead, edit that friend's parameters in `figures.ts`: head
shape, jaw, eyes, brows, nose, lips, ears, hairstyle, colours, outfit and pose.
Then run `npm run build`.

Keep the raw photos out of this folder. `.gitignore` already excludes `*.jpg`,
`*.jpeg`, `*.heic` and `*.png`.
