import { lstat, mkdir, readdir, open, unlink, rename } from 'node:fs/promises';
import { dirname, resolve, join, parse } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { randomUUID } from 'node:crypto';
import { loadConfig } from '../src/config.mjs';
import { renderSite } from '../src/render.mjs';

const project = fileURLToPath(new URL('../',import.meta.url));
const generated = new Set(['index.html','styles.css','robots.txt','sitemap.xml']);
const stat = async p => { try { return await lstat(p); } catch (e) { if (e.code === 'ENOENT') return null; throw e; } };

async function checkDirectories(path) {
  const parent=dirname(path);
  if (parent!==path) await checkDirectories(parent);
  const s=await stat(path);
  if (!s || !s.isDirectory() || s.isSymbolicLink()) throw new Error('Build output ancestor must be an existing real directory');
}

async function checkOutput(path) {
  const s=await stat(path);
  if (!s) return;
  if (!s.isFile() || s.isSymbolicLink() || s.nlink !== 1) throw new Error('Generated output path is not a single-link regular file');
}

export async function buildSite({configPath=join(project,'site.config.json'),outputDir=join(project,'dist')}={}) {
  const target=resolve(outputDir);
  if (target===parse(target).root || target===resolve(project)) throw new Error('Refusing build output in a root directory or project source');
  const config=await loadConfig(configPath);
  const files=renderSite(config);
  await checkDirectories(dirname(target));
  if (!(await stat(target))) await mkdir(target,{mode:0o755});
  await checkDirectories(target);
  const existing=await readdir(target);
  for(const name of existing){
    if(!generated.has(name)) throw new Error('Unexpected file in build directory; use a dedicated output directory');
    await checkOutput(join(target,name));
  }
  const temps=[];
  try {
    for (const [name,content] of files) {
      if (!generated.has(name)) throw new Error('Unexpected generated file');
      const temp=join(target,`.voss-build-${randomUUID()}.tmp`);
      const handle=await open(temp,'wx',0o644);
      temps.push(temp);
      try { await handle.writeFile(content,'utf8'); } finally { await handle.close(); }
      await checkOutput(join(target,name));
      await rename(temp, join(target,name));
    }
    for (const name of existing) if(!files.has(name)) {
      const stale=join(target,name); await checkOutput(stale); await unlink(stale);
    }
  } finally {
    for(const temp of temps) try { await unlink(temp); } catch (e) { if(e.code !== 'ENOENT') throw e; }
  }
  return {files:[...files.keys()],indexable:config.indexable};
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  try {
    if (process.argv.length !== 2) throw new Error('Usage: node scripts/build.mjs');
    const result=await buildSite();
    console.log(`Built ${result.files.length} static files; indexing ${result.indexable?'enabled':'disabled'}.`);
  } catch {
    console.error('Build failed. Check configuration, output directory permissions and generated-file safety.');
    process.exitCode=1;
  }
}
