type ToolDef = {
  type: "function";
  function: {
    name: string;
    description: string;
    parameters: {
      type: "object";
      properties: Record<string, unknown>;
      required: string[];
    };
  };
};

// SCREENER tools: signal fetching + deployment
export const SCREENER_TOOLS: ToolDef[] = [
  {
    type: "function",
    function: {
      name: "fetch_trending_tokens",
      description:
        "Fetch the current candidate board using GMGN-first cross-chain discovery with minimal fallback, plus Base activity, new-token burst detection, and explicit X deploy signals. Returns a backend-ranked shortlist with signalScore, signalTier, deployUrgency, freshness, narrative hints, and needsTwitterConfirmation to minimize LLM reasoning.",
      parameters: {
        type: "object",
        properties: {
          chains: {
            type: "array",
            items: { type: "string", enum: ["sol", "bsc"] },
            description: 'Chains to fetch from. Default: ["sol", "bsc"]',
          },
        },
        required: [],
      },
    },
  },
  {
    type: "function",
    function: {
      name: "get_token_data",
      description:
        "Get detailed token data from Dexscreener for a specific token address on a given chain. Returns volume, price change, liquidity, market cap.",
      parameters: {
        type: "object",
        properties: {
          chain: { type: "string", description: "Chain: solana, bsc, or base" },
          address: { type: "string", description: "Token contract address" },
        },
        required: ["chain", "address"],
      },
    },
  },

  {
    type: "function",
    function: {
      name: "search_twitter",
      description:
        "Search Twitter/X for mentions of a keyword, token symbol, or explicit bot deploy posts. Returns tweets with engagement metrics and total engagement score.",
      parameters: {
        type: "object",
        properties: {
          query: { type: "string", description: 'Search query, e.g. "HYPE solana" or "$PEPE"' },
        },
        required: ["query"],
      },
    },
  },
  {
    type: "function",
    function: {
      name: "check_deploy_history",
      description:
        "Check if we have previously deployed a token with the given source symbol on a given chain. Returns past deploys with their performance metrics to inform the deploy decision.",
      parameters: {
        type: "object",
        properties: {
          sourceSymbol: {
            type: "string",
            description: "The original token symbol on the source chain",
          },
          sourceChain: { type: "string", description: "solana or bsc" },
        },
        required: ["sourceSymbol", "sourceChain"],
      },
    },
  },
  {
    type: "function",
    function: {
      name: "select_tracked_wallet",
      description:
        "Select the best tracked wallet for thematic context. Pass relevant tags to match the wallet category to the token theme (e.g. sol_influencer for Solana memes).",
      parameters: {
        type: "object",
        properties: {
          preferredTags: {
            type: "array",
            items: { type: "string" },
            description: 'Tags to match, e.g. ["meme", "solana"]',
          },
        },
        required: [],
      },
    },
  },
  {
    type: "function",
    function: {
      name: "deploy_token",
      description:
        "Deploy a new token on Base via Clanker SDK. Handles Pinata upload, reward config, and on-chain deployment. Use for cross-chain replication OR high-intent social frontrunning (e.g. @clanker requests). All required fields must be supplied in one complete JSON object, and imageUrl must be a real reachable asset URL, not a placeholder like example.com.",
      parameters: {
        type: "object",
        properties: {
          name: { type: "string", description: "Token name" },
          symbol: { type: "string", description: "Token symbol (max 8 chars)" },
          imageUrl: {
            type: "string",
            description:
              "Optional. Use imageUrl from candidate data if present. Omit if not available — executor auto-resolves from Dexscreener. NEVER use unrelated images (e.g. Bitcoin/ETH logos).",
          },
          description: { type: "string", description: "Token description for metadata" },
          trackedWalletAddress: {
            type: "string",
            description: "Address from select_tracked_wallet (used for state tracking)",
          },
          trackedWalletLabel: {
            type: "string",
            description: "Human label of selected tracked wallet",
          },
          sourceTokenAddress: {
            type: "string",
            description: "Original token address on source chain",
          },
          sourceTokenSymbol: {
            type: "string",
            description: "Original token symbol on source chain",
          },
          sourceChain: { type: "string", description: "solana, bsc, or base" },
          triggerSignal: {
            type: "string",
            description:
              "What triggered this deploy: gmgn_volume_spike, dexscreener_boost, twitter_signal, etc.",
          },
          socialLinks: {
            type: "object",
            properties: {
              website: { type: "string" },
              twitter: { type: "string" },
            },
            description: "Optional social links for token metadata",
          },
          aiContext: {
            type: "object",
            properties: {
              platform: { type: "string" },
              messageId: { type: "string" },
              id: { type: "string" },
            },
            description: "AI-generated context for Clanker verification",
          },
        },
        required: [
          "name",
          "symbol",
          "description",
          "trackedWalletAddress",
          "trackedWalletLabel",
          "sourceTokenAddress",
          "sourceTokenSymbol",
          "sourceChain",
          "triggerSignal",
        ],
      },
    },
  },
];

// MANAGER tools: monitoring + fee claiming + lessons
export const MANAGER_TOOLS: ToolDef[] = [
  {
    type: "function",
    function: {
      name: "list_deployed_tokens",
      description:
        "List deployed tokens in a compact format for decision making. Optionally filter by status (active, dead, pending).",
      parameters: {
        type: "object",
        properties: {
          status: {
            type: "string",
            enum: ["active", "dead", "pending"],
            description: "Filter by status. Omit for all tokens.",
          },
        },
        required: [],
      },
    },
  },
  {
    type: "function",
    function: {
      name: "get_token_performance",
      description:
        "Get current on-chain performance for a deployed token: volume_24h, txns, liquidity, price change from GMGN/Base.",
      parameters: {
        type: "object",
        properties: {
          tokenAddress: { type: "string", description: "Base chain token address" },
        },
        required: ["tokenAddress"],
      },
    },
  },
  {
    type: "function",
    function: {
      name: "get_pending_rewards",
      description:
        "Check pending unclaimed LP fee rewards for a deployed token. Returns wei, ETH string, and claimable boolean.",
      parameters: {
        type: "object",
        properties: {
          tokenAddress: { type: "string", description: "Base chain token address" },
        },
        required: ["tokenAddress"],
      },
    },
  },
  {
    type: "function",
    function: {
      name: "claim_rewards",
      description: "Claim pending LP fee rewards for a deployed token. Returns txHash on success.",
      parameters: {
        type: "object",
        properties: {
          tokenAddress: { type: "string", description: "Base chain token address" },
        },
        required: ["tokenAddress"],
      },
    },
  },
  {
    type: "function",
    function: {
      name: "update_token_status",
      description: "Update the status of a deployed token in state.json.",
      parameters: {
        type: "object",
        properties: {
          tokenAddress: { type: "string" },
          status: { type: "string", enum: ["active", "dead", "pending"] },
          volume24h: { type: "number", description: "Latest 24h volume for state update" },
        },
        required: ["tokenAddress", "status"],
      },
    },
  },
  {
    type: "function",
    function: {
      name: "record_lesson",
      description:
        "Record a lesson learned from analyzing a deployed token performance. Used for improving future deploy decisions.",
      parameters: {
        type: "object",
        properties: {
          tokenAddress: { type: "string", description: "Token this lesson is about (optional)" },
          outcome: { type: "string", enum: ["profitable", "dead", "pending"] },
          content: { type: "string", description: "The lesson content — specific and actionable" },
          role: { type: "string", enum: ["SCREENER", "MANAGER", "GENERAL"] },
          pinned: { type: "boolean", description: "Pin this lesson to always include in prompts" },
          confidence: { type: "number", description: "0.0 to 1.0 confidence score" },
        },
        required: ["outcome", "content", "role", "confidence"],
      },
    },
  },
  {
    type: "function",
    function: {
      name: "batch_get_active_metadata",
      description:
        "Fetch volume, market cap, and pending rewards for ALL active deployed tokens in a single batch call. Use this at the start of a MANAGER cycle for maximum efficiency.",
      parameters: {
        type: "object",
        properties: {},
        required: [],
      },
    },
  },
];

// Tools available to all roles
export const GENERAL_TOOLS: ToolDef[] = [
  {
    type: "function",
    function: {
      name: "get_wallet_balance",
      description:
        "Get current ETH balance of our wallet on Base, plus USD conversion when price data is available.",
      parameters: { type: "object", properties: {}, required: [] },
    },
  },
  {
    type: "function",
    function: {
      name: "notify_telegram",
      description:
        "Send a notification message to the Telegram bot. message must be a complete non-empty string; do not send partial JSON or blank summaries.",
      parameters: {
        type: "object",
        properties: {
          message: { type: "string", description: "Message to send" },
        },
        required: ["message"],
      },
    },
  },
  {
    type: "function",
    function: {
      name: "get_wallet_config",
      description:
        "Get the current signer wallet plus whether a custom signer private key is configured, and the effective token admin and LP fee recipient settings.",
      parameters: { type: "object", properties: {}, required: [] },
    },
  },
  {
    type: "function",
    function: {
      name: "set_wallet_config",
      description:
        "Update wallet settings used by deploy/claim flows. Use signerPrivateKey, tokenAdmin and/or feeRecipient, or resetToDefault to clear overrides.",
      parameters: {
        type: "object",
        properties: {
          signerPrivateKey: {
            type: "string",
            description: "Optional deployer private key override (0x-prefixed 32-byte hex)",
          },
          tokenAdmin: { type: "string", description: "Optional token admin address override" },
          feeRecipient: { type: "string", description: "Optional LP fee recipient override" },
          resetToDefault: {
            type: "boolean",
            description: "Reset both overrides back to OUR_WALLET",
          },
        },
        required: [],
      },
    },
  },
  {
    type: "function",
    function: {
      name: "get_deploy_preferences",
      description:
        "Get full deploy/runtime preferences including signer wallet, token admin, fee recipient, deploy fee settings, quiet hours, and morning briefing schedule.",
      parameters: { type: "object", properties: {}, required: [] },
    },
  },
  {
    type: "function",
    function: {
      name: "set_deploy_preferences",
      description:
        "Update deploy/runtime preferences such as signerPrivateKey, tokenAdmin, feeRecipient, feeType, human-friendly fee percentages, defaultMarketCap, vanityAddress, quiet hours, and morning briefing settings.",
      parameters: {
        type: "object",
        properties: {
          signerPrivateKey: { type: "string" },
          tokenAdmin: { type: "string" },
          feeRecipient: { type: "string" },
          feeType: { type: "string", enum: ["static", "dynamic"] },
          clankerFeePercent: {
            type: "number",
            description: "Static fee percentage for clanker side, e.g. 10 for 10%",
          },
          pairedFeePercent: {
            type: "number",
            description: "Static fee percentage for paired side, e.g. 10 for 10%",
          },
          minFeePercent: { type: "number", description: "Dynamic fee minimum percentage, 1-10" },
          maxFeePercent: { type: "number", description: "Dynamic fee maximum percentage, 1-10" },
          minEthReserve: { type: "number" },
          defaultMarketCap: { type: "number", description: "Alias for defaultMarketCapEth." },
          defaultMarketCapEth: {
            type: "number",
            description: "Starting market cap target in ETH units.",
          },
          vanityAddress: { type: "boolean" },
          quietHoursEnabled: { type: "boolean" },
          quietHoursStart: { type: "string" },
          quietHoursEnd: { type: "string" },
          morningBriefingEnabled: { type: "boolean" },
          morningBriefingTime: { type: "string" },
        },
        required: [],
      },
    },
  },
  {
    type: "function",
    function: {
      name: "get_base_flow",
      description:
        "Get the lane-aware Base opportunity payload for deploy-on-Base decisions. Returns candidates plus factories and laneSummary across factory pairs, volume burst, smart-wallet-in, and x-tagged lanes.",
      parameters: { type: "object", properties: {}, required: [] },
    },
  },
  {
    type: "function",
    function: {
      name: "get_copycat_candidates",
      description:
        "Get the current copycat-ready candidate list for manual operator review. Returns tokens that are suitable to replicate on Base, ranked with rationale, nextLikelyTickers, and deploy readiness.",
      parameters: {
        type: "object",
        properties: {
          chains: {
            type: "array",
            items: { type: "string", enum: ["sol", "bsc"] },
            description: 'Chains to fetch from. Default: ["sol", "bsc"]',
          },
        },
        required: [],
      },
    },
  },
  {
    type: "function",
    function: {
      name: "get_source_health",
      description:
        "Get current health of upstream data sources such as GMGN, Twitter, Farcaster, and Base activity. Use this to avoid over-trusting degraded sources.",
      parameters: { type: "object", properties: {}, required: [] },
    },
  },
  {
    type: "function",
    function: {
      name: "get_market_intelligence",
      description:
        "Get a compact market-intelligence summary derived from recent lessons and deployed-token patterns. Returns currentMeta, emergingMeta, priorityFocus, avoidTags, nextWaveHypotheses, and a ranked metaBoard.",
      parameters: { type: "object", properties: {}, required: [] },
    },
  },
  {
    type: "function",
    function: {
      name: "get_agent_control",
      description:
        "Get the current control-plane status for screener and manager agents, including whether each loop is enabled and any scheduled actions.",
      parameters: { type: "object", properties: {}, required: [] },
    },
  },
  {
    type: "function",
    function: {
      name: "set_agent_control",
      description:
        "Control screener/manager loops. Actions: start, stop, pause, resume, run_now, schedule_start, schedule_stop, set_interval. Use target screener, manager, or all. For schedule actions, pass at as HH:MM or ISO datetime. For set_interval, pass intervalMinutes.",
      parameters: {
        type: "object",
        properties: {
          target: { type: "string", enum: ["screener", "manager", "all"] },
          action: {
            type: "string",
            enum: [
              "start",
              "stop",
              "pause",
              "resume",
              "run_now",
              "schedule_start",
              "schedule_stop",
              "set_interval",
            ],
          },
          at: {
            type: "string",
            description:
              "Required for schedule_start/schedule_stop. Accepts HH:MM or ISO datetime.",
          },
          intervalMinutes: {
            type: "number",
            description: "Required for set_interval. Number of minutes between runs.",
          },
        },
        required: ["target", "action"],
      },
    },
  },
  {
    type: "function",
    function: {
      name: "get_env",
      description:
        "List current environment variables from .env. Sensitive values (PRIVATE_KEY, API_KEY) are masked by default unless showSecrets is true.",
      parameters: {
        type: "object",
        properties: {
          showSecrets: {
            type: "boolean",
            description: "Set to true to unmask sensitive keys (HIGH SECURITY RISK).",
          },
        },
        required: [],
      },
    },
  },
  {
    type: "function",
    function: {
      name: "set_env",
      description:
        "Update or add an environment variable to the .env file. Use for PRIVATE_KEY, RPC URLs, or API keys. Affects next process start or manual restart.",
      parameters: {
        type: "object",
        properties: {
          key: { type: "string", description: "Env var key, e.g. ALCHEMY_RPC" },
          value: { type: "string", description: "New value" },
        },
        required: ["key", "value"],
      },
    },
  },
  {
    type: "function",
    function: {
      name: "get_config",
      description:
        "Retrieve the effective runtime config view. Screening comes from repo-managed policy; runtime overrides include deployment, management, operations, and LLM settings.",
      parameters: { type: "object", properties: {}, required: [] },
    },
  },
  {
    type: "function",
    function: {
      name: "set_config",
      description:
        "Update runtime-overrideable config sections only. Use for management, operations, or LLM settings. Screening thresholds are locked to repo-managed policy files.",
      parameters: {
        type: "object",
        properties: {
          management: {
            type: "object",
            description: "Update claimThresholdEth, deadTokenVolume24h, etc.",
          },
          operations: {
            type: "object",
            description: "Update quietHoursEnabled/Start/End, notificationLevel, etc.",
          },
          llm: {
            type: "object",
            description: "Update model choices (screenerModel, analysisModel) and temperature.",
          },
        },
        required: [],
      },
    },
  },
  {
    type: "function",
    function: {
      name: "search_tokens_by_symbol",
      description:
        "Search for existing tokens across Base, Solana, and BSC by ticker/symbol. Returns a list of matching tokens with addresses and basic metrics. Use this to check if a requested social-trigger token already exists or if a rival version is more successful.",
      parameters: {
        type: "object",
        properties: {
          symbol: { type: "string", description: 'Ticker to search for, e.g. "FAST"' },
          chain: { type: "string", description: "Chain: base, solana, or bsc. Default: base" },
        },
        required: ["symbol"],
      },
    },
  },
];
