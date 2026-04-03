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

async function testCrossChainFallbacks() {
  console.log('\n--- Testing Cross-Chain Native Fallbacks ---');
  const checks = [
    ['Dexscreener Profiles', 'https://api.dexscreener.com/token-profiles/latest/v1'],
    ['GeckoTerminal New Pools', 'https://api.geckoterminal.com/api/v2/networks/solana/new_pools?page=1'],
  ] as const;

  for (const [label, url] of checks) {
    try {
      const res = await fetch(url, {
        headers: {
          'Accept': 'application/json',
          'User-Agent': getRandomUserAgent(),
        },
        signal: AbortSignal.timeout(10000),
      });
      const text = await res.text();
      console.log(`${label} Status: ${res.status}`);
      console.log(`${label} Sample: ${text.slice(0, 160)}`);
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      console.log(`${label} Error: ${message}`);
    }
  }
}

async function testTwitter() {
  console.log('\n--- Testing Twitter ---');
  const apiKey = process.env.TWITTERAPI_IO_KEY;
  if (!apiKey) {
    console.log('Twitter API Key missing');
    return;
  }
  try {
    const params = new URLSearchParams({ query: 'base', max_results: '1' });
    const res = await fetch(`https://api.twitterapi.io/twitter/tweet/advanced_search?${params}`, {
      headers: { 'X-API-Key': apiKey },
      signal: AbortSignal.timeout(10000)
    });
    console.log(`Twitter Status: ${res.status}`);
    if (res.status === 200) {
        const data = await res.json() as any;
        console.log(`Twitter Success: Received ${data.tweets?.length || 0} tweets`);
    } else {
        console.log('Twitter Response:', await res.text());
    }
  } catch (err) {
    console.log(`Twitter Error: ${err.message}`);
  }
}

async function run() {
  await testGmgn();
  await testCrossChainFallbacks();
  await testTwitter();
}

run();
