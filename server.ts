import express, { Request, Response } from "express";
import path from "path";
import { createServer as createViteServer } from "vite";
import { GoogleGenAI, Type } from "@google/genai";
import dotenv from "dotenv";

dotenv.config();

// Globally handle unhandled database, API, or WebSocket promise rejections safely to maintain absolute server uptime
process.on("unhandledRejection", (reason, promise) => {
  console.warn("Global safety captured a rejected Promise:", reason);
});

process.on("uncaughtException", (error) => {
  console.warn("Global safety captured an uncaught exception:", error);
});

function getCurrencyPairCategory(pair: string): string {
  const majors = ["EUR/USD", "GBP/USD", "USD/JPY", "AUD/USD", "USD/CAD", "USD/CHF", "NZD/USD"];
  const crosses = ["EUR/GBP", "EUR/JPY", "EUR/CHF", "EUR/AUD", "EUR/CAD", "EUR/NZD", "GBP/JPY", "GBP/CHF", "GBP/AUD", "GBP/CAD", "GBP/NZD", "AUD/JPY", "NZD/JPY", "CAD/JPY", "CHF/JPY", "AUD/CAD", "AUD/NZD", "AUD/CHF", "NZD/CAD", "NZD/CHF", "CAD/CHF"];
  const exotics = ["USD/TRY", "USD/ZAR", "USD/MXN", "USD/SGD", "USD/HKD", "USD/NOK", "USD/SEK", "USD/DKK", "EUR/TRY", "GBP/ZAR"];

  const cleanPair = (pair || "").trim().toUpperCase();
  if (cleanPair === "CUSTOM" || !cleanPair) return "CUSTOM FINANCIAL ASSET (Needs individual structure and decimal calibration)";
  if (majors.includes(cleanPair)) return "MAJOR FOREX PAIR - High-liquidity, tight institutional spreads, heavy algorithmic order matching, and high session-driven correlation.";
  if (crosses.includes(cleanPair)) return "MINOR/CROSS FOREX PAIR - Medium-liquidity, variable spreads, extreme cross-rate fluctuations, and deep institutional overlapping pools.";
  if (exotics.includes(cleanPair)) return "EXOTIC FOREX PAIR - Lower-liquidity, wide institutional spreads, high slippage risk, and extreme sensitivity to geopolitical and macroeconomic country-specific news cycles.";
  return `CUSTOM ASSET PROFILE: "${cleanPair}" - Custom trader-defined pair. Tailor pip calculations, session liquidity structures, and structural boundaries to its custom dynamic volatility indexes.`;
}

async function startServer() {
  const app = express();
  const PORT = 3000;

  // Set higher body limits to comfortably support up to 2 high-resolution screenshots
  app.use(express.json({ limit: "50mb" }));
  app.use(express.urlencoded({ limit: "50mb", extended: true }));

  // API Endpoints
  app.post("/api/analyze", async (req: Request, res: Response): Promise<void> => {
    try {
      const { 
        image,          // Live fallback for single legacy charts
        htfImage,       // HTF Chart Screen
        ltfImage,       // LTF Chart Screen
        dailyImage,     // 1D Chart
        fourHourImage,  // 4H Chart
        oneHourImage,   // 1H Chart
        thirtyMinImage, // 30M Chart
        fifteenMinImage, // 15M Chart
        tenMinImage,    // 10M Chart
        fiveMinImage,   // 5M Chart
        strategy,       // Trading Strategy Selected
        htfTrend,       // Select Trend from sidebar input (Bullish / Bearish / Ranging)
        newsContext,    // News Events / Economic text events input
        customApiKey,   // Custom UI Supplied API Key
        selectedPair    // Selected Currency Pair (e.g., EUR/USD, GBP/JPY)
      } = req.body;

      if (
        !image && !htfImage && !ltfImage && 
        !dailyImage && !fourHourImage && !oneHourImage && 
        !thirtyMinImage && !fifteenMinImage && !tenMinImage && !fiveMinImage
      ) {
        res.status(400).json({ error: "Missing chart attachments. Please upload at least one screenshot to analyze." });
        return;
      }

      // Check key selection: custom user api key OR platform general secret key
      const activeApiKey = customApiKey || process.env.GEMINI_API_KEY;

      if (!activeApiKey) {
        res.status(401).json({
          error: "Gemini API key is not configured. Please supply an API key in the Settings sidebar or verify your workspace parameters."
        });
        return;
      }

      const ai = new GoogleGenAI({
        apiKey: activeApiKey,
        httpOptions: {
          headers: {
            "User-Agent": "aistudio-build",
          }
        }
      });

      const imageParts: any[] = [];

      // Helper to match and parse base64 strings and push them with their corresponding semantic context
      const appendTimeframeImage = (imgRaw: string | undefined, tfLabel: string) => {
        if (!imgRaw) return;
        const matches = imgRaw.match(/^data:([a-zA-Z0-9]+\/[a-zA-Z0-9-.+]+);base64,(.*)$/);
        if (matches && matches.length === 3) {
          // Push a helper context string first to orient the multimodal decoder of the active timeframe chart
          imageParts.push({ text: `[TIMEFRAME: ${tfLabel}]` });
          imageParts.push({
            inlineData: {
              mimeType: matches[1],
              data: matches[2],
            }
          });
        }
      };

      // Sequentially load the structured multi-timeframe files in Top-Down descending order
      appendTimeframeImage(dailyImage, "DAILY (1D)");
      appendTimeframeImage(fourHourImage, "4-HOUR (4H)");
      appendTimeframeImage(oneHourImage, "1-HOUR (1H)");
      appendTimeframeImage(thirtyMinImage, "30-MINUTE (30M)");
      appendTimeframeImage(fifteenMinImage, "15-MINUTE (15M)");
      appendTimeframeImage(tenMinImage, "10-MINUTE (10M)");
      appendTimeframeImage(fiveMinImage, "5-MINUTE (5M)");

      // Legacy fallback structures
      if (imageParts.length === 0) {
        appendTimeframeImage(htfImage, "HTF CHART (Higher Timeframe Bias)");
        appendTimeframeImage(ltfImage, "LTF CHART (Lower Timeframe Execution)");
        if (imageParts.length === 0 && image) {
          appendTimeframeImage(image, "SINGLE CHART");
        }
      }

      if (imageParts.length === 0) {
        res.status(400).json({ error: "No valid image data generated. Make sure your upload contains proper base64 screenshots." });
        return;
      }

    // Construct system instruction tailored for advanced SMC trading confluences
    const systemInstruction = `You are an elite, world-class Institutional Order Flow Specialist, Senior Quantitative Trading Expert, and Smart Money Concepts (SMC) Advisor.
Your objective is to provide high-probability, flawless technical analysis based on a strict Top-Down Multi-Timeframe (MTF) alignment, Volume Spread Analysis (VSA), Liquidity sweeps, and Economic fundamental impact.

You are given screenshots of the charts corresponding to the following specific timeframes (some may be absent; you must synthesize whatever are provided):
- Higher Timeframes (📅 Daily/1D, 4-Hour/4H, 1-Hour/1H) for institutional trend, master bias, and primary POIs (Point of Interest).
- Medium Timeframes (⏳ 30M, 15M) for internal structure flips, fair value gaps, and retail inducement traps setting up.
- Lower Timeframes (🎯 10M, 5M) for precision Order Block mitigation, liquidity sweeps (e.g., sessions), and candle entry confirmations.

Additionally, you have user contextual filters which you MUST factor into your absolute analysis:
- Asset Currency Pair / Instrument: "${selectedPair || "EUR/USD"}"
- Dynamic Asset Profile & Volatility Behavior: "${getCurrencyPairCategory(selectedPair)}"
- User-selected HTF Trend bias: ${htfTrend || "Bullish"}
- User-provided News events/Catalyst Context: "${newsContext || "None / Normal Market Operations"}"
- Trading Strategy preference: "${strategy || "Institutional Order Flow (SMC)"}"

=== RIGOROUS QUANTITATIVE DIRECTIVES ===
1. INSTITUTIONAL MULTI-TIMEFRAME ANALYSIS (Sequential Phases):
   - Phase 1: High-Timeframe Bias (Daily, 4H, 1H): Assess Daily/4H structures, identify key swing levels, and determine major institutional order flow. Identify major HTF Point of Interest (POI).
   - Phase 2: Medium-Timeframe Structural Refinement (30M, 15M): Look for internal Market Structure Shifts (CHoCH/BOS) within the HTF POI. Pinpoint unmitigated Order Blocks, Fair Value Gaps (FVG) or imbalance zones, and filter out fake internal retail structure inducement traps (IDMs).
   - Phase 3: Low-Timeframe Execution & Confirmation (10M, 5M): Locate precise entry blocks refined to 10M/5M. Note any active liquidity sweeps (e.g. Asian session highs/lows pool, equal highs/lows) and candlestick confirmations for a high-confluence entry.

2. PRICE MATH & ASSET SPECIFICATIONS:
   - Asset Tailoring: Customize all price levels, pip decimal formatting (e.g., 5 decimals for standard EUR/USD, GBP/USD, AUD/USD majors; 3 decimals for JPY yen cross pairs), and volatility assumptions based on "${selectedPair || "EUR/USD"}" behavior.
   - Stop Loss Trigger: Provide a safe invalidation level. Stop Loss must be safely tucked behind key swing highs or lows.
   - Multi-Stage Targets: Provide clear Take Profit targets: TP1 (near-term opposing liquidity or minor structure), TP2 (medium-term structural swing levels), TP3 (extreme liquidity sweeps boundary).

3. FUNDAMENTAL NEWS STRESS FILTER:
   - News Trigger Check: Read user economic text context: "${newsContext || "None"}". If major events like "CPI", "FOMC", "NFP", "Rate Dec", or inflation-related indexes are imminent, YOU MUST set 'isHighImpactEventImminent' as true, and adjust risk metrics (e.g. recommend wider SL, shift premium entry deep, or flag higher caution). Set trade direction to 'WATCH' if news risk is catastrophic.

4. SETUP PERFORMANCE METRICS:
   - Calculate mathematical Risk-to-Reward ratio (e.g., 1:3.5, 1:4.8) based on entry, Stop Loss, and Take Profits.
   - Compute a Confluence & Confidence Score (%) from 0 to 100 based on the number of criteria met.`;

    const prompt = `Perform a comprehensive, elite, top-down multi-timeframe SMC institutional analysis specifically for "${selectedPair || "EUR/USD"}". 
Synthesize the provided timeframe charts (descending from Daily/4H/1H down to 30M/15M, and down to 10M/5M) sequentially using the 3-Phase technical routine:
- Phase 1: HTF Trend & Primary POI Bias
- Phase 2: MTF Structural Refinement & Idm/Fvg Detection
- Phase 3: LTF Mitigation, Session Liquidity Sweeps, & Entry Triggers

Provide an optimized, safe trade setup with specific prices, custom pip ranges suited to ${selectedPair || "EUR/USD"}, confluences, and a clear Confidence Score. Incorporate news risk context ("${newsContext || "None"}") and HTF trend bias ("${htfTrend || "Bullish"}"). Map the findings exactly into the required JSON schema structure.`;

      const responseSchema = {
        type: Type.OBJECT,
        properties: {
          smc: {
            type: Type.OBJECT,
            properties: {
              marketStructure: {
                type: Type.OBJECT,
                properties: {
                  bias: { type: Type.STRING, description: "Must be: Bullish, Bearish, Neutral, or Ranging" },
                  structureType: { type: Type.STRING, description: "Must be: BOS, CHoCH, MSS (Market Structure Shift), or Ranging" },
                  details: { type: Type.STRING, description: "Actionable details on structural swing breaks, sweeps and bias" },
                  inducementFilter: {
                    type: Type.OBJECT,
                    properties: {
                      hasIdmTrap: { type: Type.BOOLEAN, description: "True if there is an active fake structure trap in the internal range" },
                      trapLevel: { type: Type.STRING, description: "The price range / zone where the retail inducement trap sits" },
                      details: { type: Type.STRING, description: "Explanation of why internal fake structure is filtered out to avoid loss" }
                    },
                    required: ["hasIdmTrap", "trapLevel", "details"]
                  }
                },
                required: ["bias", "structureType", "details", "inducementFilter"]
              },
              orderBlocks: {
                type: Type.ARRAY,
                items: {
                  type: Type.OBJECT,
                  properties: {
                    type: { type: Type.STRING, description: "Bullish OB, Bearish OB, Breaker Block, Mitigation Block, Mitigated, or Unmitigated" },
                    priceLevel: { type: Type.STRING, description: "Price level or price zone boundaries" },
                    hasInbalanceOrFvg: { type: Type.BOOLEAN, description: "True if there is an active Fair Value Gap/Imbalance directly above/below the OB" },
                    details: { type: Type.STRING, description: "Quantitative write-up on OB strength and origin" }
                  },
                  required: ["type", "priceLevel", "hasInbalanceOrFvg", "details"]
                }
              },
              fairValueGaps: {
                type: Type.ARRAY,
                items: {
                  type: Type.OBJECT,
                  properties: {
                    status: { type: Type.STRING, description: "Open, Filled, or Partially Filled" },
                    range: { type: Type.STRING, description: "Price range of the gap imbalance" },
                    description: { type: Type.STRING, description: "Analytical significance of this liquidity draw" }
                  },
                  required: ["status", "range", "description"]
                }
              },
              liquidityPools: {
                type: Type.ARRAY,
                items: {
                  type: Type.OBJECT,
                  properties: {
                    type: { type: Type.STRING, description: "BSL (Buy-Side Liquidity), SSL (Sell-Side Liquidity), EQH (Equal Highs), EQL (Equal Lows), or Trendline Liquidity" },
                    level: { type: Type.STRING, description: "Key price level representing high resting orders density" },
                    description: { type: Type.STRING, description: "How institutional money will hunt/sweep this level" }
                  },
                  required: ["type", "level", "description"]
                }
              },
              premiumDiscount: {
                type: Type.OBJECT,
                properties: {
                  zone: { type: Type.STRING, description: "Premium Zone (Short Bias), Discount Zone (Long Bias), or Equilibrium (Wait)" },
                  explanation: { type: Type.STRING, description: "Fibo sweet spot check" },
                  fibLevels: {
                    type: Type.OBJECT,
                    properties: {
                      zero: { type: Type.STRING, description: "0.0% level (swing high)" },
                      goldenPocket: { type: Type.STRING, description: "50% - 61.8% sweet equilibrium zone for deep entries" },
                      one: { type: Type.STRING, description: "100.0% level (swing low)" }
                    },
                    required: ["zero", "goldenPocket", "one"]
                  }
                },
                required: ["zone", "explanation", "fibLevels"]
              }
            },
            required: ["marketStructure", "orderBlocks", "fairValueGaps", "liquidityPools", "premiumDiscount"]
          },
          technicals: {
            type: Type.OBJECT,
            properties: {
              supportResistance: {
                type: Type.ARRAY,
                items: {
                  type: Type.OBJECT,
                  properties: {
                    type: { type: Type.STRING, description: "Support or Resistance" },
                    level: { type: Type.STRING, description: "Key level value" },
                    strength: { type: Type.STRING, description: "Strong, Medium, or Weak" }
                  },
                  required: ["type", "level", "strength"]
                }
              },
              candlestickPatterns: {
                type: Type.ARRAY,
                items: {
                  type: Type.OBJECT,
                  properties: {
                    pattern: { type: Type.STRING, description: "e.g., Shooting Star, Daily Hammer, Engulfing" },
                    significance: { type: Type.STRING, description: "Bullish sweep trigger, bearish distribution etc" },
                    location: { type: Type.STRING, description: "Which timeframe block or key zone location" }
                  },
                  required: ["pattern", "significance", "location"]
                }
              },
              volumeSpreadAnalysis: {
                type: Type.OBJECT,
                properties: {
                  bias: { type: Type.STRING, description: "Must be: High-Volume Accumulation, Institutional Selling / Distribution, Effort vs Result Inefficiency, Climactic Volume Sweep, or Low Volume No-Demand Re-test" },
                  details: { type: Type.STRING, description: "VSA evaluation linking high transaction output with structural reaction" }
                },
                required: ["bias", "details"]
              },
              trendlines: { type: Type.STRING, description: "General trendlines notes" }
            },
            required: ["supportResistance", "candlestickPatterns", "volumeSpreadAnalysis", "trendlines"]
          },
          newsConfluence: {
            type: Type.OBJECT,
            properties: {
              newsInputProvided: { type: Type.STRING, description: "Summarize user provided macro text events" },
              isHighImpactEventImminent: { type: Type.BOOLEAN, description: "Set to TRUE if CPI, FOMC, NFP, FED rates, or major inflation details are found" },
              threatLevel: { type: Type.STRING, description: "Must be: 'High Risk - News Imminent', 'Moderate Risk - Buffer Advised', or 'Sturdy - Low Event Probability'" },
              setupAdjustment: { type: Type.STRING, description: "State precisely how entry ranges are adjusted or stop losses moved wider to buffer spike volatility" },
              sentimentFilter: { type: Type.STRING, description: "Macro risk sentiment direction" }
            },
            required: ["newsInputProvided", "isHighImpactEventImminent", "threatLevel", "setupAdjustment", "sentimentFilter"]
          },
          psychology: {
            type: Type.OBJECT,
            properties: {
              retailTraps: {
                type: Type.ARRAY,
                items: {
                  type: Type.OBJECT,
                  properties: {
                    name: { type: Type.STRING, description: "Double bottom breakout trap, descending trendline retail trap, etc" },
                    trapPrice: { type: Type.STRING, description: "Exact boundary price representing fake signals" },
                    howItHunts: { type: Type.STRING, description: "How smart money is sweeping these emotional positions" }
                  },
                  required: ["name", "trapPrice", "howItHunts"]
                }
              },
              marketSentiment: {
                type: Type.OBJECT,
                properties: {
                  phase: { type: Type.STRING, description: "Fear, Greed, Indecision, Accumulation, or Distribution" },
                  guidance: { type: Type.STRING, description: "Discipline rule instructions" }
                },
                required: ["phase", "guidance"]
              },
              patienceFactor: { type: Type.STRING, description: " дисциплина trigger advice" }
            },
            required: ["retailTraps", "marketSentiment", "patienceFactor"]
          },
          tradeSetup: {
            type: Type.OBJECT,
            properties: {
              direction: { type: Type.STRING, description: "BUY, SELL, or WATCH" },
              entryZone: { type: Type.STRING, description: "Exact range entry prices" },
              stopLoss: { type: Type.STRING, description: "Calculated safeguard invalidation boundary price" },
              takeProfit1: { type: Type.STRING, description: "Target level Stage 1 exit" },
              takeProfit2: { type: Type.STRING, description: "Target level Stage 2 exit" },
              takeProfit3: { type: Type.STRING, description: "Target level Stage 3 extreme exit" },
              riskToReward: { type: Type.STRING, description: "e.g. 1:4.8, 1:3.2 calculated mathematically" },
              confidenceScore: { type: Type.INTEGER, description: "Dynamic scoring percent 0 to 100 based on structure confluences" },
              confluences: {
                type: Type.ARRAY,
                items: { type: Type.STRING },
                description: "List of rules triggering compliance (e.g. HTF bias match + unmitigated LTF OB tap + FVG filled)"
              },
              setupSummary: { type: Type.STRING, description: "Detailed narrative synthesizing institutional play" },
              isHighRiskWarning: { type: Type.BOOLEAN, description: "Must be TRUE if has imminent news threat, otherwise FALSE" }
            },
            required: ["direction", "entryZone", "stopLoss", "takeProfit1", "takeProfit2", "takeProfit3", "riskToReward", "confidenceScore", "confluences", "setupSummary", "isHighRiskWarning"]
          }
        },
        required: ["smc", "technicals", "newsConfluence", "psychology", "tradeSetup"]
      };

      // Query Gemini 3.5 Flash using multi-visual inputs
      const response = await ai.models.generateContent({
        model: "gemini-3.5-flash",
        contents: { parts: [...imageParts, { text: prompt }] },
        config: {
          systemInstruction: systemInstruction,
          responseMimeType: "application/json",
          responseSchema: responseSchema,
          temperature: 0.1, // Zero-in on high technical precision
        }
      });

      const jsonText = response.text;
      if (!jsonText) {
        throw new Error("Unable to retrieve structured results. Please check alignment of charts.");
      }

      const parsedAnalysis = JSON.parse(jsonText);
      res.json(parsedAnalysis);

    } catch (error: any) {
      console.error("Analysis Failure:", error);
      res.status(500).json({
        error: error.message || "An error occurred while generating structural metrics."
      });
    }
  });

  // Serve static UI if in production; otherwise configure Vite dev middleware
  if (process.env.NODE_ENV !== "production") {
    const vite = await createViteServer({
      server: { 
        middlewareMode: true,
        hmr: {
          overlay: false,
        },
        watch: process.env.DISABLE_HMR === 'true' ? null : {},
      },
      appType: "spa",
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.join(process.cwd(), "dist");
    app.use(express.static(distPath));
    app.get("*", (req, res) => {
      res.sendFile(path.join(distPath, "index.html"));
    });
  }

  app.listen(PORT, "0.0.0.0", () => {
    console.log(`Express custom server running on http://0.0.0.0:${PORT}`);
  });
}

startServer();
