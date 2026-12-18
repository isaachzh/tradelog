import { copyFile, mkdir } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';

const resolvePackage = createRequire(import.meta.url);
const worker = dirname(resolvePackage.resolve('tesseract.js/package.json'));
const core = dirname(resolvePackage.resolve('tesseract.js-core/package.json'));
const english = dirname(resolvePackage.resolve('@tesseract.js-data/eng/package.json'));
const destination = new URL('../public/ocr/', import.meta.url);
await mkdir(destination, { recursive: true });
for (const [source, name] of [
  [join(worker, 'dist', 'worker.min.js'), 'worker.min.js'],
  [join(worker, 'dist', 'worker.min.js.LICENSE.txt'), 'worker.min.js.LICENSE.txt'],
  [join(core, 'tesseract-core-lstm.wasm.js'), 'tesseract-core-lstm.wasm.js'],
  [join(core, 'tesseract-core-lstm.wasm'), 'tesseract-core-lstm.wasm'],
  [join(core, 'LICENSE'), 'tesseract-core.LICENSE'],
  [join(english, '4.0.0_best_int', 'eng.traineddata.gz'), 'eng.traineddata.gz'],
  [join(english, 'README.md'), 'eng.traineddata.README.md'],
]) {
  await copyFile(source, new URL(name, destination));
}
