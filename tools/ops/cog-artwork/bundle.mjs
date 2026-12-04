#!/usr/bin/env node
// CoG icon envelope v1: magic | 12-byte nonce | AES-256-GCM ciphertext | 16-byte tag.
// The magic is authenticated as associated data. The payload is a fixed list of base64 files.
import { createCipheriv, createDecipheriv, randomBytes } from 'node:crypto';
import { lstatSync, mkdirSync, readFileSync, realpathSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const magic = Buffer.from('COG-ARTWORK\x01', 'ascii');
const nonceBytes = 12;
const tagBytes = 16;
const maxFileBytes = 256 * 1024;
const files = Object.freeze([
  ...['earth', 'fire', 'metal', 'water', 'wood'].flatMap(name => [`${name}.png`, `${name}-active.png`]),
  ...['creation', 'guard', 'life', 'lock', 'mind', 'space'].map(name => `${name}.svg`),
]);
const maxBundleBytes = files.length * (Math.ceil(maxFileBytes / 3) * 4 + 4) + 128;

function readBounded(file, max) {
  const stat = lstatSync(file);
  if (!stat.isFile() || stat.size > max) throw new Error('Expected a regular file within the size limit.');
  return readFileSync(file);
}

function readKey(file) {
  const raw = readBounded(file, 66);
  try {
    const text = raw.toString('latin1');
    if (!/^[\da-f]{64}(?:\r?\n)?$/i.test(text)) throw new Error('Expected a 256-bit hexadecimal key file.');
    return Buffer.from(text.slice(0, 64), 'hex');
  } finally {
    raw.fill(0);
  }
}

function readIcons(dir) {
  return files.map(name => readBounded(path.join(dir, name), maxFileBytes));
}

function encrypt(icons, key) {
  const nonce = randomBytes(nonceBytes);
  const cipher = createCipheriv('aes-256-gcm', key, nonce, { authTagLength: tagBytes });
  cipher.setAAD(magic);
  const payload = JSON.stringify(icons.map(icon => icon.toString('base64')));
  return Buffer.concat([magic, nonce, cipher.update(payload, 'utf8'), cipher.final(), cipher.getAuthTag()]);
}

function decrypt(bundle, key) {
  const start = magic.length + nonceBytes;
  if (bundle.length <= start + tagBytes || !bundle.subarray(0, magic.length).equals(magic)) {
    throw new Error('Not a CoG artwork v1 bundle.');
  }
  const decipher = createDecipheriv('aes-256-gcm', key, bundle.subarray(magic.length, start), { authTagLength: tagBytes });
  decipher.setAAD(magic);
  decipher.setAuthTag(bundle.subarray(-tagBytes));
  const payload = Buffer.concat([decipher.update(bundle.subarray(start, -tagBytes)), decipher.final()]);
  try {
    const parsed = JSON.parse(payload.toString('utf8'));
    if (!Array.isArray(parsed) || parsed.length !== files.length) throw new Error('Unexpected icon count.');
    return parsed.map(data => {
      if (typeof data !== 'string') throw new Error('Invalid icon payload.');
      const icon = Buffer.from(data, 'base64');
      if (!icon.length || icon.length > maxFileBytes || icon.toString('base64') !== data) {
        throw new Error('Invalid icon payload.');
      }
      return icon;
    });
  } finally {
    payload.fill(0);
  }
}

function writeIcons(dir, icons) {
  const repo = realpathSync(fileURLToPath(new URL('../../../', import.meta.url)));
  const resolved = path.resolve(dir);
  const dest = path.join(realpathSync(path.dirname(resolved)), path.basename(resolved));
  const relative = path.relative(repo, dest);
  if (!relative || (relative !== '..' && !relative.startsWith(`..${path.sep}`) && !path.isAbsolute(relative))) {
    throw new Error('Plaintext output must be outside this checkout.');
  }
  // Require a fresh private directory; the operator controls its parent's ACL and web reachability.
  mkdirSync(dest, { mode: 0o700 });
  files.forEach((name, i) => writeFileSync(path.join(dest, name), icons[i], { flag: 'wx', mode: 0o600 }));
}

function main([command, keyFile, bundleFile, dir, ...extra]) {
  if (!['seal', 'verify', 'open'].includes(command) || !keyFile || !bundleFile || !dir || extra.length) {
    throw new Error('Usage: node bundle.mjs seal|verify|open KEY_FILE BUNDLE_FILE ICON_DIR');
  }
  const key = readKey(keyFile);
  try {
    if (command === 'seal') {
      writeFileSync(bundleFile, encrypt(readIcons(dir), key), { flag: 'wx', mode: 0o600 });
    } else {
      const icons = decrypt(readBounded(bundleFile, maxBundleBytes), key);
      if (command === 'verify') {
        if (!readIcons(dir).every((icon, i) => icon.equals(icons[i]))) throw new Error('Icon bytes differ.');
      } else {
        writeIcons(dir, icons);
      }
    }
    console.log(`CoG artwork ${command}: ${files.length} files.`);
  } finally {
    key.fill(0);
  }
}

try {
  main(process.argv.slice(2));
} catch (error) {
  console.error(`CoG artwork: ${error.message}`);
  process.exitCode = 1;
}
