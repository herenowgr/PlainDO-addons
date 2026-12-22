// Packs files into a .tar.gz and keeps the helper executable, which a ZIP made on Windows cannot do.
// Usage: node package-linux.mjs <archive.tar.gz> <folder name> <name=path>...
import { readFileSync, writeFileSync } from 'node:fs';
import { gzipSync } from 'node:zlib';

const [archive, folder, ...files] = process.argv.slice(2);

function entry(name, content, mode) {
  const header = Buffer.alloc(512);
  const octal = (value, at, size) => header.write(`${value.toString(8).padStart(size - 1, '0')}\0`, at, 'latin1');
  if (Buffer.byteLength(name) > 100) throw new Error(`The name is too long: ${name}`);
  header.write(name, 0);
  octal(mode, 100, 8);
  octal(0, 108, 8);
  octal(0, 116, 8);
  octal(content.length, 124, 12);
  octal(0, 136, 12);
  header.write('        0', 148, 'latin1');
  header.write('ustar\u000000', 257, 'latin1');
  octal(header.reduce((sum, byte) => sum + byte, 0), 148, 7);
  return Buffer.concat([header, content, Buffer.alloc((512 - (content.length % 512)) % 512)]);
}

const entries = files.map((file) => {
  const [name, path] = [file.slice(0, file.indexOf('=')), file.slice(file.indexOf('=') + 1)];
  return entry(`${folder}/${name}`, readFileSync(path), name === 'plaindo-capture-helper' ? 0o755 : 0o644);
});
writeFileSync(archive, gzipSync(Buffer.concat([...entries, Buffer.alloc(1024)])));
console.log(`Created ${archive}`);
