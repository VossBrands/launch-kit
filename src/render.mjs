import { validateConfig } from './config.mjs';

const escape = value => String(value).replace(/[&<>"']/g, ch => ({ '&':'&amp;', '<':'&lt;', '>':'&gt;', '"':'&quot;', "'":'&#39;' })[ch]);
const styles = `
:root { color-scheme:light; --bg:#f6f7fa; --ink:#172139; --muted:#49566e; --accent:#1948c6; --line:#d9e0ea; --paper:#fff; font-family:system-ui,-apple-system,BlinkMacSystemFont,"Segoe UI",sans-serif; }
*{box-sizing:border-box} body{margin:0;background:var(--bg);color:var(--ink);line-height:1.65;overflow-wrap:anywhere} a{color:var(--accent);text-underline-offset:.22em} a:focus-visible{outline:3px solid #c24400;outline-offset:4px} .skip{position:absolute;top:0;left:1rem;transform:translateY(-120%);padding:.6rem 1rem;background:#fff;z-index:10} .skip:focus{transform:translateY(0)} .wrap{width:min(1120px,calc(100% - 3rem));margin-inline:auto} header{border-bottom:1px solid var(--line);background:var(--paper)} header .wrap{display:flex;align-items:center;justify-content:space-between;gap:1rem;padding-block:1.2rem;flex-wrap:wrap} .brand{font-weight:750;letter-spacing:-.04em;color:var(--ink);text-decoration:none;max-width:100%} nav{display:flex;gap:1.5rem;flex-wrap:wrap} nav a{font-size:.95rem;color:var(--muted)} .hero{padding-block:clamp(4rem,10vw,8rem);background:radial-gradient(ellipse at 90% 10%,#deebff,transparent 56%);border-bottom:1px solid var(--line)} .hero .wrap{display:grid;grid-template-columns:minmax(0,1.3fr) minmax(0,.7fr);gap:3rem;align-items:center} h1,h2,h3{line-height:1.16;margin-top:0;letter-spacing:-.045em} h1{font-size:clamp(2.5rem,6vw,4.7rem);margin-bottom:1.5rem} h2{font-size:clamp(1.8rem,4vw,2.8rem)} h3{font-size:1.35rem} .eyebrow{font-size:.8rem;text-transform:uppercase;letter-spacing:.13em;font-weight:650;color:var(--accent)} .lead{font-size:1.16rem;color:var(--muted);max-width:62ch} .button{display:inline-block;background:var(--accent);color:#fff;padding:.8rem 1.2rem;border-radius:.65rem;text-decoration:none;font-weight:650;margin-top:1rem}.button:hover{background:#14389b} .panel{padding:2rem;background:var(--paper);border:1px solid var(--line);border-radius:1rem;box-shadow:0 20px 60px #18355c13} .panel p,.card p{color:var(--muted)} .panel ol{padding-left:1.25rem} .panel li{margin-block:.65rem} section{padding-block:4.5rem} .grid{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:1rem} .card{padding:1.5rem;border:1px solid var(--line);background:var(--paper);border-radius:.9rem} .number{font-size:.85rem;font-weight:650;color:var(--accent);margin-bottom:1.4rem} .next{background:#e8eefb;border-top:1px solid var(--line);border-bottom:1px solid var(--line)} .next p{max-width:68ch} footer{background:var(--paper);padding-block:1.6rem;color:var(--muted);font-size:.9rem} @media(max-width:760px){.hero .wrap,.grid{grid-template-columns:1fr}.wrap{width:calc(100% - 2rem)}nav{gap:1rem}section{padding-block:3rem}.hero .wrap{gap:1.5rem}.panel{padding:1.3rem}}
`.trim()+'\n';

export function renderSite(input) {
  const c = validateConfig(input);
  const name = escape(c.name), desc = escape(c.description), origin = escape(c.siteUrl);
  const metadata = c.indexable ?
    `<link rel="canonical" href="${origin}/">\n<meta name="robots" content="index, follow">\n<meta property="og:title" content="${name}">\n<meta property="og:description" content="${desc}">\n<meta property="og:type" content="website">\n<meta property="og:url" content="${origin}/">` :
    '<meta name="robots" content="noindex, nofollow">';
  const html = `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${name}</title>
<meta name="description" content="${desc}">
${metadata}
<link rel="stylesheet" href="/styles.css">
</head>
<body id="top">
<a class="skip" href="#main">Skip to content</a>
<header><div class="wrap"><a class="brand" href="#top">${name}</a><nav aria-label="Main navigation"><a href="#features">Starter features</a><a href="#next">Before launch</a></nav></div></header>
<main id="main" tabindex="-1">
<div class="hero"><div class="wrap"><div>
<p class="eyebrow">Starter landing page</p><h1>${name}</h1><p class="lead">${desc}</p><a class="button" href="#features">Explore the starter</a>
</div><aside class="panel" aria-label="Starter checklist"><h2>Make it yours.</h2><p>This sample is a starting point, not a live product dashboard.</p><ol><li>Replace starter content with your product information.</li><li>Check accessible navigation and responsive layout.</li><li>Review your production domain and indexing settings.</li></ol></aside></div></div>
<section id="features"><div class="wrap"><p class="eyebrow">Sample content</p><h2>A foundation for your own project</h2><div class="grid">
<article class="card"><p class="number">01 / Structure</p><h3>Clear information</h3><p>Use a concise headline, readable sections, and a clear next action for your audience.</p></article>
<article class="card"><p class="number">02 / Access</p><h3>Responsive layout</h3><p>Start with semantic HTML, keyboard focus, and adaptable layouts. Validate your final site before release.</p></article>
<article class="card"><p class="number">03 / Discovery</p><h3>Search readiness</h3><p>Configure page metadata and explicitly opt in to indexing when the production site is ready. Search visibility is not guaranteed.</p></article>
</div></div></section>
<section class="next" id="next"><div class="wrap"><h2>Before launch</h2><p>Review all sample copy and replace it with verified information about your own product. This template contains no account creation, billing, analytics, or payment processing.</p><a href="#top">Back to top</a></div></section>
</main>
<footer><div class="wrap">${name} · Starter template</div></footer>
</body></html>
`;
  const files = new Map([['index.html',html],['styles.css',styles],['robots.txt', c.indexable ? `User-agent: *\nAllow: /\nSitemap: ${c.siteUrl}/sitemap.xml\n`:'User-agent: *\nDisallow: /\n']]);
  if (c.indexable) files.set('sitemap.xml',`<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9"><url><loc>${origin}/</loc></url></urlset>\n`);
  return files;
}
