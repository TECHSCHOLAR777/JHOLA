# Vendored frontend libraries

Copied unchanged from the npm tarballs. No build step; `index.html` maps the bare
specifier `preact` to the local file with an import map.

| File | Package | Source file in tarball |
| --- | --- | --- |
| `preact-10.29.8.module.js` | preact@10.29.8 | `dist/preact.module.js` |
| `preact-hooks-10.29.8.module.js` | preact@10.29.8 | `hooks/dist/hooks.module.js` |
| `htm-3.1.1.module.js` | htm@3.1.1 | `dist/htm.module.js` |

To upgrade: `npm pack preact@<v> htm@<v>`, copy the same files, rename with the
new version, update the import map in `index.html` and the imports in `public/app/h.js`.
