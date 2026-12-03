// Tell Bing (and the other IndexNow engines: Yandex, Seznam, Naver) that the
// site's pages changed, so new hours or pages show up in days, not weeks.
// Bing's index feeds ChatGPT search and Microsoft Copilot.
//
// Run after a production deploy:  npm run indexnow
// It reads the live sitemap and submits every URL in it. The key below is
// public by design: it must match public/<key>.txt on the live site.

const HOST = 'www.tressaworld.com';
const KEY = '5f489e21a493a983f734d3f731ba167d';

const sitemap = await fetch(`https://${HOST}/sitemap.xml`).then((r) => {
  if (!r.ok) throw new Error(`sitemap.xml: HTTP ${r.status}`);
  return r.text();
});
const urlList = [...sitemap.matchAll(/<loc>([^<]+)<\/loc>/g)]
  .map((m) => m[1].trim())
  .filter((u) => new URL(u).host === HOST);

if (!urlList.length) {
  console.error(`No ${HOST} URLs in the sitemap; nothing submitted.`);
  process.exit(1);
}

const res = await fetch('https://api.indexnow.org/indexnow', {
  method: 'POST',
  headers: { 'Content-Type': 'application/json; charset=utf-8' },
  body: JSON.stringify({
    host: HOST,
    key: KEY,
    keyLocation: `https://${HOST}/${KEY}.txt`,
    urlList,
  }),
});

// 200 = accepted, 202 = accepted (key check pending).
console.log(`IndexNow: HTTP ${res.status} for ${urlList.length} URLs`);
if (res.status >= 300) {
  console.error(await res.text());
  process.exit(1);
}
