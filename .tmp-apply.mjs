import fs from 'node:fs';
import path from 'node:path';
const base = '.lvpa/mirror/openalgo/frontend';
for (const name of fs.readdirSync('patches').filter((n) => n.startsWith('openalgo.frontend-')).sort()) {
  const d = JSON.parse(fs.readFileSync(path.join('patches', name), 'utf8'));
  for (const f of d.files ?? []) {
    const rel = f.file.split('frontend:openalgo/frontend/')[1];
    const at = path.join(base, rel);
    if (!fs.existsSync(at)) { console.log('MISSING', name, rel); continue; }
    let text = fs.readFileSync(at, 'utf8').replace(/\r\n/g, '\n');
    for (const [i, r] of f.replacements.entries()) {
      const count = text.split(r.find).length - 1;
      if (count !== 1) { console.log('LOST', name.slice(0, 40), rel, 'rep', i + 1, 'count', count, JSON.stringify(r.find).slice(0, 70)); continue; }
      text = text.replace(r.find, () => r.replace);
    }
    if (rel.endsWith('navigation.ts')) {
      console.log('navigation entry count', text.split("{ href: '").length - 1, 'NavItem', text.split('export interface NavItem').length - 1);
      const at2 = text.indexOf("from 'lucide-react'");
      console.log('after lucide:', JSON.stringify(text.slice(at2 + 20, at2 + 120)));
    }
  }
}
const html = fs.readFileSync(path.join(base, 'index.html'), 'utf8').replace(/\r\n/g, '\n');
const hp = JSON.parse(fs.readFileSync('patches/openalgo.frontend-writes-the-document-in-the-word-it-states.patch.json', 'utf8'));
const r = hp.files[0].replacements[0];
console.log('html count', html.split(r.find).length - 1);
console.log('html out', JSON.stringify(html.replace(r.find, () => r.replace).slice(0, 80)));
