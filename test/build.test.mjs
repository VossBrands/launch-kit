import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp,writeFile,readFile,readdir,mkdir,symlink,link,rm } from 'node:fs/promises';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { validateConfig, loadConfig } from '../src/config.mjs';
import { renderSite } from '../src/render.mjs';
import { buildSite } from '../scripts/build.mjs';

const sample={name:'Starter',description:'Concise sample.',siteUrl:'https://example.test',indexable:false};
async function fixture(t,config=sample){
  const root=await mkdtemp(join(tmpdir(),'voss-launch-build-'));
  t.after(()=>rm(root,{recursive:true,force:true}));
  const configPath=join(root,'site.json'),outputDir=join(root,'dist');
  await writeFile(configPath,JSON.stringify(config));
  return {root,configPath,outputDir};
}
test('no indexing unless explicitly enabled',()=>{
  const {indexable,...rest}=sample;
  assert.equal(validateConfig(rest).indexable,false);
  const files=renderSite(rest);
  assert.deepEqual([...files.keys()],['index.html','styles.css','robots.txt']);
  assert.match(files.get('index.html'),/noindex, nofollow/);
  assert.doesNotMatch(files.get('index.html'),/rel="canonical"/);
  assert.match(files.get('robots.txt'),/Disallow: \//);
});
test('production indexing requires valid explicit root HTTPS domain',()=>{
  for(const siteUrl of ['http://launch.example','https://example.test','https://example.org','https://localhost','https://a.internal','https://a.corp','https://a.localdomain','https://a.intranet','https://a.alt','https://a.home.arpa','https://127.0.0.1','https://user@real.com','https://real.com:443','https://real.com/path','https://real.com/.','https://real.com?','https://real.com#','https://real.com\\x','https://-bad.com','https://real.com.','https://real..com']){
    assert.throws(()=>validateConfig({...sample,siteUrl,indexable:true}));
  }
  const files=renderSite({...sample,siteUrl:'https://Launch-Kit.org/',indexable:true});
  assert.match(files.get('index.html'),/rel="canonical" href="https:\/\/launch-kit.org\//);
  assert.match(files.get('robots.txt'),/Sitemap: https:\/\/launch-kit.org\/sitemap.xml/);
  assert.match(files.get('sitemap.xml'),/<loc>https:\/\/launch-kit.org\/<\/loc>/);
});
test('reject invalid config shape and bounded strings',()=>{
  for(const obj of [null,[],{...sample,extra:true},{...sample,name:''},{...sample,name:'x'.repeat(81)},{...sample,description:'x'.repeat(241)},{...sample,indexable:'true'},{...sample,description:'foo\nbar'}]) assert.throws(()=>validateConfig(obj));
});
test('render escapes inert text and attributes',()=>{
  const html=renderSite({...sample,name:'<script>alert(1)</script>',description:'" ><img src=x onerror=evil> &'}).get('index.html');
  assert.doesNotMatch(html,/<script|<img/);
  assert.match(html,/&lt;script&gt;alert\(1\)&lt;\/script&gt;/);
  assert.match(html,/&quot; &gt;&lt;img/);
  assert.match(html,/Skip to content/);
  assert.match(html,/aria-label="Main navigation"/);
});
test('fresh build and indexing toggle remove stale generated outputs',async t=>{
  const f=await fixture(t,{...sample,siteUrl:'https://launch-kit.org',indexable:true});
  assert.equal((await buildSite(f)).indexable,true);
  assert.deepEqual((await readdir(f.outputDir)).sort(),['index.html','robots.txt','sitemap.xml','styles.css']);
  await writeFile(f.configPath,JSON.stringify(sample));
  await buildSite(f);
  assert.deepEqual((await readdir(f.outputDir)).sort(),['index.html','robots.txt','styles.css']);
  assert.match(await readFile(join(f.outputDir,'index.html'),'utf8'),/noindex/);
});
test('reject unexpected output files without touching them',async t=>{
  const f=await fixture(t);await mkdir(f.outputDir);
  await writeFile(join(f.outputDir,'keep.txt'),'keep');
  await assert.rejects(()=>buildSite(f),/Unexpected file/);
  assert.equal(await readFile(join(f.outputDir,'keep.txt'),'utf8'),'keep');
});
// Some Windows accounts lack the specific permission to create symlinks.
// Only fixture creation may skip; assertions and all non-symlink tests still run.
async function createTestSymlink(t, source, destination, type) {
  try {
    await symlink(source, destination, type);
    return true;
  } catch (error) {
    if (process.platform !== 'win32' || !['EPERM','EACCES','ENOTSUP'].includes(error.code)) throw error;
    t.skip('Windows does not permit symlink fixture creation (' + error.code + ')');
    return false;
  }
}
test('reject output directory symlink without touching target',async t=>{
  const f=await fixture(t);
  const real=join(f.root,'real');await mkdir(real);
  const outside=join(real,'outside.txt');await writeFile(outside,'keep');
  if (!await createTestSymlink(t,real,f.outputDir,'dir')) return;
  await assert.rejects(()=>buildSite(f),/real directory/);
  assert.equal(await readFile(outside,'utf8'),'keep');
});
test('reject output file symlink without touching target',async t=>{
  const f=await fixture(t);await mkdir(f.outputDir);
  const outside=join(f.root,'outside.txt');await writeFile(outside,'keep');
  const suspect=join(f.outputDir,'index.html');
  if (!await createTestSymlink(t,outside,suspect,'file')) return;
  await assert.rejects(()=>buildSite(f),/regular file/);
  assert.equal(await readFile(outside,'utf8'),'keep');
});
test('reject output file hardlink without touching target',async t=>{
  const f=await fixture(t);await mkdir(f.outputDir);
  const outside=join(f.root,'outside.txt');await writeFile(outside,'keep');
  await link(outside,join(f.outputDir,'index.html'));
  await assert.rejects(()=>buildSite(f),/regular file/);
  assert.equal(await readFile(outside,'utf8'),'keep');
});

test('duplicate config keys fail even when escaped; string contents do not count',async t=>{
  const f=await fixture(t);
  const base=JSON.stringify(sample).slice(0,-1);
  for(const duplicate of [',"indexable":true}',',"index\u0061ble":false}',',"name":"Second"}']){
    await writeFile(f.configPath,base+duplicate);
    await assert.rejects(()=>loadConfig(f.configPath),/Duplicate config field/);
  }
  await writeFile(f.configPath,JSON.stringify({...sample,description:'Text: "indexable": true and {brackets}'}));
  assert.equal((await loadConfig(f.configPath)).indexable,false);
});
test('config loading rejects symlink',async t=>{
  const f=await fixture(t);
  const other=join(f.root,'other.json');
  await writeFile(other,JSON.stringify(sample));
  await rm(f.configPath);
  if (!await createTestSymlink(t,other,f.configPath,'file')) return;
  await assert.rejects(()=>loadConfig(f.configPath),/regular JSON file/);
});
test('config loading rejects hardlink, directories, oversized and malformed UTF-8',async t=>{
  const f=await fixture(t);
  const other=join(f.root,'other.json');
  await writeFile(other,JSON.stringify(sample));
  await rm(f.configPath);await link(other,f.configPath);
  await assert.rejects(()=>loadConfig(f.configPath),/regular JSON file/);
  await rm(f.configPath);await mkdir(f.configPath);
  await assert.rejects(()=>loadConfig(f.configPath),/regular JSON file/);
  await rm(f.configPath,{recursive:true});
  await writeFile(f.configPath,Buffer.alloc(8193,32));
  await assert.rejects(()=>loadConfig(f.configPath),/8 KiB/);
  const malformed=Buffer.concat([Buffer.from('{"name":"'),Buffer.from([0xff]),Buffer.from('","description":"x","siteUrl":"https://example.test"}')]);
  await writeFile(f.configPath,malformed);
  await assert.rejects(()=>loadConfig(f.configPath),/valid UTF-8 JSON/);
});
test('handwritten llms.txt in output is rejected and preserved',async t=>{
  const f=await fixture(t);
  await mkdir(f.outputDir);
  const manual=join(f.outputDir,'llms.txt');
  await writeFile(manual,'handwritten content');
  await assert.rejects(()=>buildSite(f),/Unexpected file/);
  assert.equal(await readFile(manual,'utf8'),'handwritten content');
});
