// Lists the files of a built site with their checksums, for the copy that opens without a connection.
// Run with: node Browser/list-files.mjs <folder>
import { createHash } from 'node:crypto';
import { readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join, sep } from 'node:path';

const folder = process.argv[2];
// "Hey Glint" is large, and talking needs a connection anyway. The compressed twins are for other servers.
const left = path => /^ear\/|\.(br|gz)$|^(files\.json|sw\.js|glint-helper\.mjs)$/.test(path);
const paths = readdirSync(folder, { recursive: true, withFileTypes: true }).filter(each => each.isFile())
  .map(each => join(each.parentPath, each.name).slice(join(folder, sep).length).split(sep).join('/')).filter(path => !left(path)).sort();
const files = Object.fromEntries(paths.map(path => [path, createHash('sha256').update(readFileSync(join(folder, path))).digest('hex')]));
const version = createHash('sha256').update(JSON.stringify(files)).digest('hex').slice(0, 12);
writeFileSync(join(folder, 'files.json'), JSON.stringify({ version, files }));
console.log(`${paths.length} files, version ${version}`);
