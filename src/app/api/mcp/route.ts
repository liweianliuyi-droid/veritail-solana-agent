import { NextRequest, NextResponse } from "next/server";
import {
  runMegafilterRadar,
  runTokenDueDiligence,
  runTreasuryAudit,
} from "@/lib/agent";

const MCP_TOOLS = [
  {
    name: "veritail_token_due_diligence",
    description:
      "Run a 100% grounded Solana long-tail token due-diligence audit combining CoinGecko Onchain pools/holders/OHLCV, Solana Mainnet L1 mint/freeze authority verification, and Jupiter TWAP exit slippage simulation.",
    inputSchema: {
      type: "object",
      properties: {
        query: {
          type: "string",
          description: "Solana Base58 token mint address or ticker symbol (e.g. JUP, BONK, WIF).",
        },
      },
      required: ["query"],
    },
  },
  {
    name: "veritail_megafilter_radar",
    description:
      "Scan Solana long-tail DEX pools via CoinGecko Onchain Megafilter / Trending feeds using natural-language criteria and explain the top anomaly mover.",
    inputSchema: {
      type: "object",
      properties: {
        prompt: {
          type: "string",
          description:
            "Natural language screening thesis, e.g. 'Solana pools with >$75k liquidity and bullish 1h buy pressure'.",
        },
      },
      required: ["prompt"],
    },
  },
  {
    name: "veritail_treasury_audit",
    description:
      "Audit any Solana wallet or Squads DAO multisig treasury on-chain, compute Liquidity-Adjusted Realizable NAV after pool-depth slippage, and prepare a Jupiter de-risking route.",
    inputSchema: {
      type: "object",
      properties: {
        walletAddress: {
          type: "string",
          description: "Solana Base58 wallet or Squads multisig address.",
        },
      },
      required: ["walletAddress"],
    },
  },
];

export async function GET() {
  return NextResponse.json({
    name: "veritail-solana-mcp",
    version: "1.0.0",
    protocol: "Model Context Protocol (JSON-RPC 2.0 Streamable HTTP)",
    tools: MCP_TOOLS,
  });
}

export async function POST(req: NextRequest) {
  let rpcId: string | number | null = null;
  try {
    const body = await req.json();
    rpcId = body?.id ?? null;
    const method: string = body?.method || "";
    const cgKey = req.headers.get("x-coingecko-key") || undefined;

    if (method === "initialize") {
      return NextResponse.json({
        jsonrpc: "2.0",
        id: rpcId,
        result: {
          protocolVersion: "2024-11-05",
          capabilities: { tools: {} },
          serverInfo: { name: "veritail-solana-mcp", version: "1.0.0" },
        },
      });
    }

    if (method === "tools/list") {
      return NextResponse.json({
        jsonrpc: "2.0",
        id: rpcId,
        result: { tools: MCP_TOOLS },
      });
    }

    if (method === "tools/call") {
      const toolName = body?.params?.name;
      const args = body?.params?.arguments || {};

      if (toolName === "veritail_token_due_diligence") {
        const res = await runTokenDueDiligence(String(args.query || "JUP"), {
          coingeckoApiKey: cgKey,
        });
        return NextResponse.json({
          jsonrpc: "2.0",
          id: rpcId,
          result: {
            content: [
              {
                type: "text",
                text: JSON.stringify(
                  {
                    headline: res.executiveMemo.headline,
                    score: res.score,
                    memo: res.executiveMemo.narrativeBullets,
                    recommendation: res.executiveMemo.actionableRecommendation,
                    verifiedClaims: res.grounding.claims,
                  },
                  null,
                  2
                ),
              },
            ],
          },
        });
      }

      if (toolName === "veritail_megafilter_radar") {
        const res = await runMegafilterRadar(
          String(args.prompt || "Solana pools >$50k liquidity"),
          undefined,
          { coingeckoApiKey: cgKey }
        );
        return NextResponse.json({
          jsonrpc: "2.0",
          id: rpcId,
          result: {
            content: [
              {
                type: "text",
                text: JSON.stringify(
                  {
                    scannerMode: res.scannerMode,
                    parsedFilters: res.parsedFilters,
                    spotlightExplanation: res.spotlight.movementExplanation,
                    topPools: res.pools.slice(0, 8),
                  },
                  null,
                  2
                ),
              },
            ],
          },
        });
      }

      if (toolName === "veritail_treasury_audit") {
        const res = await runTreasuryAudit(String(args.walletAddress || ""), {
          coingeckoApiKey: cgKey,
        });
        return NextResponse.json({
          jsonrpc: "2.0",
          id: rpcId,
          result: {
            content: [
              {
                type: "text",
                text: JSON.stringify(
                  {
                    walletAddress: res.walletAddress,
                    paperNavUsd: res.totalPaperNavUsd,
                    realizableNavUsd: res.totalRealizableNavUsd,
                    liquidityHaircutPct: res.liquidityHaircutPct,
                    rebalanceActions: res.rebalanceActions,
                    topPositions: res.positions.slice(0, 10),
                  },
                  null,
                  2
                ),
              },
            ],
          },
        });
      }

      return NextResponse.json({
        jsonrpc: "2.0",
        id: rpcId,
        error: { code: -32601, message: `Unknown tool: ${toolName}` },
      });
    }

    return NextResponse.json({
      jsonrpc: "2.0",
      id: rpcId,
      error: { code: -32601, message: `Unsupported MCP method: ${method}` },
    });
  } catch (err: any) {
    return NextResponse.json({
      jsonrpc: "2.0",
      id: rpcId,
      error: { code: -32000, message: err?.message || "MCP internal error" },
    });
  }
}
