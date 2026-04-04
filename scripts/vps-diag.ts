import { fetch } from 'bun';

const getRandomUserAgent = () => {
  const uas = [
    'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/122.0.0.0 Safari/537.36',
    'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/122.0.0.0 Safari/537.36',
    'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/122.0.0.0 Safari/537.36',
    'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/121.0.0.0 Safari/537.36',
    'Mozilla/5.0 (Macintosh; Intel Mac OS X 14_3_1) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/121.0.0.0 Safari/537.36',
  ];
  return uas[Math.floor(Math.random() * uas.length)];
};

async function testGmgn() {
  console.log('\n--- Testing GMGN ---');
  const headers = {
    'User-Agent': getRandomUserAgent(),
    'Accept': 'application/json, text/plain, */*',
    'Accept-Language': 'en-US,en;q=0.9',
    'Referer': 'https://gmgn.ai/',
    'Origin': 'https://gmgn.ai',
    'x-api-key': process.env.GMGN_API_KEY || '',
  } as Record<string, string>;

  const directUrl = 'https://gmgn.ai/defi/quotation/v1/rank/base/swaps/1h?orderby=swaps&direction=desc&limit=5';
  const freeProxyUrl = `https://api.codetabs.com/v1/proxy?quest=${encodeURIComponent(directUrl)}`;

  try {
    const directRes = await fetch(directUrl, { headers, signal: AbortSignal.timeout(10000) });
    const directText = await directRes.text();
    console.log(`GMGN Direct Status: ${directRes.status}`);
    console.log(`GMGN Direct Sample: ${directText.slice(0, 160)}`);
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    console.log(`GMGN Direct Error: ${message}`);
  }

  try {
    const proxyRes = await fetch(freeProxyUrl, {
      headers: { ...headers, Referer: 'https://gmgn.ai/' },
      signal: AbortSignal.timeout(20000),
    });
    const proxyText = await proxyRes.text();
    console.log(`GMGN Free Proxy Status: ${proxyRes.status}`);
    console.log(`GMGN Free Proxy Sample: ${proxyText.slice(0, 160)}`);
    try {
      const parsed = JSON.parse(proxyText) as { data?: { rank?: unknown[] } };
      console.log(`GMGN Free Proxy JSON: yes (${parsed.data?.rank?.length || 0} tokens)`);
    } catch {
      console.log('GMGN Free Proxy JSON: no');
    }
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    console.log(`GMGN Free Proxy Error: ${message}`);
  }
}

async function testNitter() {
  console.log('\n--- Testing Nitter RSS ---');
  const nitterUrl = process.env.NITTER_URL || 'https://nitter.net';
  try {
    const res = await fetch(`${nitterUrl}/clanker/rss`, {
      headers: { 'User-Agent': getRandomUserAgent() },
      signal: AbortSignal.timeout(10000)
    });
    console.log(`Nitter Status: ${res.status}`);
    if (res.status === 200) {
      const text = await res.text();
      console.log(`Nitter Success: Received RSS content (${text.length} bytes)`);
    }
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    console.log(`Nitter Error: ${msg}`);
  }
}

async function run() {
  console.log('--- Executor Diagnostic Tool ---');
  await testGmgn();
  await testNitter();
}

run();
