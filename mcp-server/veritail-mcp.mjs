#!/usr/bin/env node
/**
 * VeriTail Standalone Stdio MCP Server
 * Exposes grounded CoinGecko Onchain + Solana L1 + Jupiter tools to Claude Desktop, Cursor, and Antigravity.
 *
 * Usage in mcp_config.json:
 * {
 *   "mcpServers": {
 *     "veritail": {
 *       "command": "node",
 *       "args": ["/absolute/path/to/veritail/mcp-server/veritail-mcp.mjs"],
 *       "env": { "COINGECKO_API_KEY": "optional_analyst_pro_key" }
 *     }
 *   }
 * }
 */

import readline from "node:readline";

const CG_KEY = (process.env.COINGECKO_API_KEY || "").trim();
const SOLANA_RPC = process.env.SOLANA_RPC_URL || "https://api.mainnet-beta.solana.com";

async function fetchCoinGeckoOnchain(path) {
  const targets = [];
  if (CG_KEY) {
    targets.push({
      url: `https://pro-api.coingecko.com/api/v3/onchain${path}`,
      headers: { Accept: "application/json", "x-cg-pro-api-key": CG_KEY },
      source: "CoinGecko Analyst Pro",
    });
  }
  targets.push({
    url: `https://api.geckoterminal.com/api/v2${path}`,
    headers: { Accept: "application/json;version=20230302" },
    source: "CoinGecko Onchain v2",
  });

  for (const t of targets) {
    const r = await fetch(t.url, { headers: t.headers });
    if (r.ok) {
      return { data: await r.json(), source: t.source, endpoint: path };
    }
  }
  throw new Error(`CoinGecko Onchain request failed for ${path}`);
}

async function fetchSolanaMintAuthorities(mint) {
  const r = await fetch(SOLANA_RPC, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      jsonrpc: "2.0",
      id: 1,
      method: "getAccountInfo",
      params: [mint, { encoding: "jsonParsed" }],
    }),
  });
  const j = await r.json();
  const info = j?.result?.value?.data?.parsed?.info || {};
  return {
    slot: j?.result?.context?.slot ?? null,
    mintAuthority: info.mintAuthority ?? null,
    freezeAuthority: info.freezeAuthority ?? null,
    decimals: info.decimals ?? 6,
  };
}

const TOOLS = [
  {
    name: "veritail_due_diligence",
    description:
      "Fetch grounded CoinGecko Onchain liquidity, top-10 holder share, GT score, and Solana L1 mint/freeze authorities for any Solana token mint.",
    inputSchema: {
      type: "object",
      properties: {
        mint: { type: "string", description: "Solana Base58 token mint address" },
      },
      required: ["mint"],
    },
  },
  {
    name: "veritail_trending_solana_pools",
    description:
      "List live trending Solana long-tail DEX pools from CoinGecko Onchain with liquidity reserve, FDV, and 1h buy/sell orderflow.",
    inputSchema: {
      type: "object",
      properties: {
        minReserveUsd: { type: "number", description: "Minimum pool reserve in USD (default 25000)" },
      },
    },
  },
];

async function handleRpc(msg) {
  const { id, method, params } = msg;
  if (method === "notifications/initialized") return null;

  if (method === "initialize") {
    return {
      jsonrpc: "2.0",
      id,
      result: {
        protocolVersion: "2024-11-05",
        capabilities: { tools: {} },
        serverInfo: { name: "veritail-stdio-mcp", version: "1.0.0" },
      },
    };
  }

  if (method === "tools/list") {
    return { jsonrpc: "2.0", id, result: { tools: TOOLS } };
  }

  if (method === "tools/call") {
    const name = params?.name;
    const args = params?.arguments || {};

    if (name === "veritail_due_diligence") {
      const mint = String(args.mint || "").trim();
      const [tok, info, l1] = await Promise.all([
        fetchCoinGeckoOnchain(`/networks/solana/tokens/${mint}`),
        fetchCoinGeckoOnchain(`/networks/solana/tokens/${mint}/info`),
        fetchSolanaMintAuthorities(mint),
      ]);
      const ta = tok.data?.data?.attributes || {};
      const ia = info.data?.data?.attributes || {};
      return {
        jsonrpc: "2.0",
        id,
        result: {
          content: [
            {
              type: "text",
              text: JSON.stringify(
                {
                  source: tok.source,
                  solanaSlot: l1.slot,
                  symbol: ta.symbol,
                  name: ta.name,
                  priceUsd: ta.price_usd,
                  fdvUsd: ta.fdv_usd,
                  totalReserveUsd: ta.total_reserve_in_usd,
                  volume24hUsd: ta.volume_usd?.h24,
                  gtScore: ia.gt_score,
                  holdersCount: ia.holders?.count,
                  top10HolderPct: ia.holders?.distribution_percentage?.top_10,
                  l1MintAuthority: l1.mintAuthority ?? "REVOKED",
                  l1FreezeAuthority: l1.freezeAuthority ?? "REVOKED",
                },
                null,
                2
              ),
            },
          ],
        },
      };
    }

    if (name === "veritail_trending_solana_pools") {
      const minReserve = Number(args.minReserveUsd ?? 25000);
      const res = await fetchCoinGeckoOnchain("/networks/solana/trending_pools?page=1");
      const pools = (res.data?.data || [])
        .map((p) => p.attributes || {})
        .filter((a) => Number(a.reserve_in_usd || 0) >= minReserve)
        .slice(0, 10)
        .map((a) => ({
          name: a.name,
          poolAddress: a.address,
          priceUsd: a.base_token_price_usd,
          reserveUsd: a.reserve_in_usd,
          volume24hUsd: a.volume_usd?.h24,
          change1hPct: a.price_change_percentage?.h1,
          buys1h: a.transactions?.h1?.buys,
          sells1h: a.transactions?.h1?.sells,
        }));
      return {
        jsonrpc: "2.0",
        id,
        result: {
          content: [{ type: "text", text: JSON.stringify({ source: res.source, pools }, null, 2) }],
        },
      };
    }

    return {
      jsonrpc: "2.0",
      id,
      error: { code: -32601, message: `Unknown tool: ${name}` },
    };
  }

  return {
    jsonrpc: "2.0",
    id,
    error: { code: -32601, message: `Unsupported method: ${method}` },
  };
}

const rl = readline.createInterface({ input: process.stdin, terminal: false });
rl.on("line", async (line) => {
  if (!line.trim()) return;
  try {
    const req = JSON.parse(line);
    const resp = await handleRpc(req);
    if (resp) {
      process.stdout.write(JSON.stringify(resp) + "\n");
    }
  } catch (err) {
    process.stdout.write(
      JSON.stringify({
        jsonrpc: "2.0",
        id: null,
        error: { code: -32700, message: err?.message || "Parse error" },
      }) + "\n"
    );
  }
});
