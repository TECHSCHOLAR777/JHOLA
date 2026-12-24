// Imported first by tests that reach lib/store.js: gives them a throwaway data folder.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

process.env.JHOLA_DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'jhola-unit-'));
