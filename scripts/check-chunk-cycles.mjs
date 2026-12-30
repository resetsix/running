#!/usr/bin/env node

import { readdir, readFile } from 'node:fs/promises';
import path from 'node:path';
import process from 'node:process';

const assetsDir = path.resolve(process.cwd(), 'dist/assets');
const importPattern = /(?:from|\bimport)\s*["']\.\/([^"']+\.js)["']/g;

const entries = await readdir(assetsDir);
const jsFiles = entries.filter((name) => name.endsWith('.js')).sort();

const graph = new Map();
for (const file of jsFiles) {
  const source = await readFile(path.join(assetsDir, file), 'utf8');
  const deps = new Set();
  for (const match of source.matchAll(importPattern)) {
    deps.add(match[1]);
  }
  graph.set(file, [...deps]);
}

const visited = new Set();
const active = new Set();
const cycles = [];

const visit = (node, stack) => {
  visited.add(node);
  active.add(node);
  for (const dep of graph.get(node) ?? []) {
    if (active.has(dep)) {
      cycles.push([...stack.slice(stack.indexOf(dep)), dep]);
    } else if (!visited.has(dep) && graph.has(dep)) {
      visit(dep, [...stack, dep]);
    }
  }
  active.delete(node);
};

for (const file of jsFiles) {
  if (!visited.has(file)) {
    visit(file, [file]);
  }
}

if (cycles.length > 0) {
  console.error('Circular chunk imports detected in dist/assets:');
  for (const cycle of cycles) {
    console.error(`  ${cycle.join(' -> ')}`);
  }
  process.exit(1);
}

console.log(`Chunk graph OK (${jsFiles.length} chunks, 0 circular imports).`);
