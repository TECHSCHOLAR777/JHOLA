# Vendored frontend libraries

Copied from the npm tarballs (one edit, see below). No build step.

| File | Package | Source file in tarball |
| --- | --- | --- |
| `preact-10.29.8.module.js` | preact@10.29.8 | `dist/preact.module.js` |
| `preact-hooks-10.29.8.module.js` | preact@10.29.8 | `hooks/dist/hooks.module.js` |
| `htm-3.1.1.module.js` | htm@3.1.1 | `dist/htm.module.js` |

To upgrade: `npm pack preact@<v> htm@<v>`, copy the same files, rename with the
new version and update the imports in `public/app/h.js`.

One local edit: the hooks file's `from"preact"` import is rewritten to
`from"./preact-10.29.8.module.js"`. The server's CSP is `script-src 'self'`,
which blocks an inline import map, so the bare specifier cannot be mapped.
Redo this edit after an upgrade.
