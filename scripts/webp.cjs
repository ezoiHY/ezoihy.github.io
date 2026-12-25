/* Writes a picture that was taken in the browser, a PNG as a data URL, as WebP. cwebp makes it a quarter smaller than the
 * browser would (`brew install webp`). `alpha` is the quality of the transparency: soft shadows need 80, and where there
 * are none 60 looks the same. */
const fs = require('node:fs'), { spawnSync } = require('node:child_process');
exports.write = (file, picture, alpha = 80) => {
  // The file is written in one go, so a preview that is running never copies half of it.
  const made = spawnSync('cwebp', ['-quiet', '-m', '6', '-q', '80', '-alpha_q', String(alpha), '-o', '-', '--', '-'], { input: Buffer.from(picture.split(',')[1], 'base64'), maxBuffer: 1e8 });
  if (made.error || made.status) throw new Error(`cwebp: ${made.error?.message || made.stderr}`);
  fs.writeFileSync(file, made.stdout); return made.stdout.length;
};
