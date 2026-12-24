// Builds roku/notflix-roku.zip, the file to upload to a Roku in developer mode: npm run roku
// Uses PUBLIC_TMDB_API_KEY from .env (or the environment) if it's there. Otherwise the app asks for the key on the TV.
import { existsSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const app = join(here, 'app');

const envFile = join(here, '../.env');
const env = existsSync(envFile) ? readFileSync(envFile, 'utf8') : '';
const setting = (name) => (process.env[name] ?? env.match(new RegExp(`^\\s*${name}\\s*=\\s*([^\\s#]*)`, 'm'))?.[1] ?? '').replace(/^["']|["']$/g, '');

const config = {};
for (const [key, name] of [['tmdbKey', 'PUBLIC_TMDB_API_KEY'], ['apiBase', 'PUBLIC_TMDB_BASE_URL'], ['imageBase', 'PUBLIC_TMDB_IMAGE_BASE_URL']]) {
  if (setting(name)) config[key] = setting(name);
}

const list = (dir) => readdirSync(join(app, dir), { withFileTypes: true })
  .flatMap((f) => (f.isDirectory() ? list(`${dir}${f.name}/`) : f.name.startsWith('.') ? [] : `${dir}${f.name}`));
const files = [
  ...list('').map((name) => [name, readFileSync(join(app, name))]),
  ['config.json', Buffer.from(JSON.stringify(config))],
  ['recommendations.json', readFileSync(join(here, '../src/data/recommendations.json'))],
];

// A plain uncompressed zip, so this needs no extra packages
const crc32 = (data) => {
  let crc = ~0;
  for (const byte of data) {
    crc ^= byte;
    for (let bit = 0; bit < 8; bit++) crc = (crc >>> 1) ^ (crc & 1 ? 0xedb88320 : 0);
  }
  return ~crc >>> 0;
};
const parts = [];
const directory = [];
let offset = 0;
for (const [name, data] of files) {
  const path = Buffer.from(name);
  const info = Buffer.alloc(26); // the fields both zip headers share
  info.writeUInt16LE(20, 0); // zip version needed
  info.writeUInt16LE(0x21, 8); // dated 1980-01-01
  info.writeUInt32LE(crc32(data), 10);
  info.writeUInt32LE(data.length, 14);
  info.writeUInt32LE(data.length, 18);
  info.writeUInt16LE(path.length, 22);
  const entry = Buffer.alloc(46);
  entry.write('PK\x01\x02', 'latin1');
  entry.writeUInt16LE(20, 4);
  info.copy(entry, 6);
  entry.writeUInt32LE(offset, 42);
  directory.push(entry, path);
  parts.push(Buffer.from('PK\x03\x04', 'latin1'), info, path, data);
  offset += 30 + path.length + data.length;
}
const index = Buffer.concat(directory);
const end = Buffer.alloc(22);
end.write('PK\x05\x06', 'latin1');
end.writeUInt16LE(files.length, 8);
end.writeUInt16LE(files.length, 10);
end.writeUInt32LE(index.length, 12);
end.writeUInt32LE(offset, 16);

const out = join(here, 'notflix-roku.zip');
writeFileSync(out, Buffer.concat([...parts, index, end]));
console.log(`Wrote ${out}\n${config.tmdbKey ? 'TMDB key included, so keep this file private.' : 'No TMDB key found. The app will ask for it on the TV.'}`);
