import { readFile } from 'node:fs/promises';
import { checkSource } from '../src/lib/catalog-sync.ts';
const files = ['asian-suppliers','international-suppliers','romanian-suppliers','second-hand-suppliers','ziva-dumbbells-20261108'];
const rows = [];
for (const name of files) {
  const data = JSON.parse(await readFile(new URL('../data/'+name+'.json', import.meta.url), 'utf8'));
  rows.push(...data.suppliers.flatMap(s => s.products));
}
const results = [];
for (let i=0; i<rows.length; i+=5) {
  await Promise.all(rows.slice(i,i+5).map(async row => {
    const result = await checkSource(row);
    results.push(result);
    console.log(row.name, JSON.stringify(result));
  }));
}
console.log(JSON.stringify(Object.fromEntries(['verified','missing','review','unreachable','unsupported'].map(state => [state,results.filter(r=>r.state===state).length]))));
