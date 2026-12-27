const fs = require('fs');
const path = require('path');

const ROOT = __dirname;
const DIST = path.join(ROOT, 'dist');
const ENTRIES = ['index.html', 'manifest.json', 'sw.js', 'assets', 'css', 'js'];

let fileCount = 0;
let totalBytes = 0;

function copyRecursive(src, dest) {
  const stat = fs.statSync(src);
  if (stat.isDirectory()) {
    fs.mkdirSync(dest, { recursive: true });
    for (const item of fs.readdirSync(src)) {
      copyRecursive(path.join(src, item), path.join(dest, item));
    }
    return;
  }

  // Validate JavaScript syntax before copying
  if (src.endsWith('.js')) {
    const code = fs.readFileSync(src, 'utf8');
    try {
      new Function(code);
    } catch (err) {
      console.error(`Syntax error in ${path.relative(ROOT, src)}:`, err.message);
      process.exit(1);
    }
  }

  fs.mkdirSync(path.dirname(dest), { recursive: true });
  fs.copyFileSync(src, dest);
  fileCount += 1;
  totalBytes += stat.size;
}

if (fs.existsSync(DIST)) {
  fs.rmSync(DIST, { recursive: true, force: true });
}
fs.mkdirSync(DIST, { recursive: true });

for (const entry of ENTRIES) {
  const srcPath = path.join(ROOT, entry);
  if (fs.existsSync(srcPath)) {
    copyRecursive(srcPath, path.join(DIST, entry));
  }
}

console.log(`Build succeeded!`);
console.log(`- Output: ${DIST}`);
console.log(`- Files: ${fileCount} (${(totalBytes / 1024).toFixed(1)} KB)`);
