/**
 * LINE Bot × Cloudflare AI Search
 *
 * Cloudflare Worker that receives LINE messages,
 * queries Cloudflare AI Search (AutoRAG), and replies back.
 */

export default {
  async fetch(request, env, ctx) {
    const url = new URL(request.url);

    // Health check
    if (url.pathname === "/" && request.method === "GET") {
      return Response.json({
        status: "ok",
        bot: "LINE AI Search Bot",
        timestamp: new Date().toISOString(),
      });
    }

    // Debug: Test AI Search directly (no LINE needed)
    if (url.pathname === "/test" && request.method === "POST") {
      return handleTestQuery(request, env);
    }

    // Debug: Test AI Search with GET (easy browser test)
    if (url.pathname === "/test" && request.method === "GET") {
      const query = url.searchParams.get("q") || "test";
      return handleTestQueryGet(query, env);
    }

    // LINE Webhook
    if (url.pathname === "/webhook" && request.method === "POST") {
      return handleWebhook(request, env, ctx);
    }

    return new Response("Not Found", { status: 404 });
  },
};

// ─── Debug: Test AI Search directly ─────────────────────────────

async function handleTestQuery(request, env) {
  try {
    const { query } = await request.json();
    const result = await queryAISearch(query || "test", env);
    return Response.json({ success: true, result });
  } catch (error) {
    return Response.json({ success: false, error: error.message, stack: error.stack }, { status: 500 });
  }
}

async function handleTestQueryGet(query, env) {
  try {
    const result = await queryAISearch(query, env);
    return Response.json({ success: true, result });
  } catch (error) {
    return Response.json({ success: false, error: error.message, stack: error.stack }, { status: 500 });
  }
}

// ─── LINE Webhook Handler ────────────────────────────────────────

async function handleWebhook(request, env, ctx) {
  const body = await request.text();

  // 1. Verify LINE signature
  const signature = request.headers.get("x-line-signature");
  if (!signature) {
    console.log("❌ Missing x-line-signature header");
    return new Response("Missing signature", { status: 400 });
  }

  const isValid = await verifySignature(body, signature, env.LINE_CHANNEL_SECRET);
  if (!isValid) {
    console.log("❌ Invalid signature");
    console.log("Received signature:", signature);
    return new Response("Invalid signature", { status: 403 });
  }

  console.log("✅ Signature verified");

  // 2. Parse events
  const payload = JSON.parse(body);
  const events = payload.events || [];

  console.log("📩 Received", events.length, "events");

  // 3. Process text message events in background using waitUntil
  const textEvents = events.filter(
    (e) => e.type === "message" && e.message.type === "text"
  );

  if (textEvents.length > 0 && ctx && ctx.waitUntil) {
    // Use waitUntil to process in background — return 200 to LINE immediately
    ctx.waitUntil(
      Promise.allSettled(
        textEvents.map((e) => processTextMessage(e, env))
      )
    );
  } else if (textEvents.length > 0) {
    // Fallback: await directly
    await Promise.allSettled(
      textEvents.map((e) => processTextMessage(e, env))
    );
  }

  // Return 200 immediately to LINE
  return new Response("OK", { status: 200 });
}

// ─── Process a single text message ──────────────────────────────

async function processTextMessage(event, env) {
  const userMessage = event.message.text.trim();
  const replyToken = event.replyToken;

  console.log("💬 User message:", userMessage);
  console.log("🎫 Reply token:", replyToken);

  // Handle special commands
  if (userMessage === "/help" || userMessage === "ช่วยเหลือ") {
    return replyToLine(replyToken, env, formatHelpMessage());
  }

  try {
    // Query Cloudflare AI Search
    console.log("🔍 Querying AI Search...");
    const aiResult = await queryAISearch(userMessage, env);
    console.log("✅ AI Search response received");

    // Format response
    const replyText = formatAISearchResponse(aiResult);
    console.log("📤 Replying to LINE:", replyText.substring(0, 100) + "...");

    // Reply to LINE
    await replyToLine(replyToken, env, replyText);
    console.log("✅ Reply sent successfully");
  } catch (error) {
    console.error("❌ Error processing message:", error.message, error.stack);
    try {
      await replyToLine(
        replyToken,
        env,
        `⚠️ เกิดข้อผิดพลาด: ${error.message}\n\nกรุณาลองใหม่อีกครั้ง`
      );
    } catch (replyError) {
      console.error("❌ Failed to send error reply:", replyError.message);
    }
  }
}

// ─── Cloudflare AI Search ───────────────────────────────────────

async function queryAISearch(query, env) {
  const accountId = env.CF_ACCOUNT_ID;
  const aiSearchName = env.AI_SEARCH_NAME;
  const apiToken = env.CF_AI_SEARCH_TOKEN;

  const apiUrl = `https://api.cloudflare.com/client/v4/accounts/${accountId}/autorag/rags/${aiSearchName}/ai-search`;

  console.log("🌐 AI Search URL:", apiUrl);

  const response = await fetch(apiUrl, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${apiToken}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      query: query,
      rewrite_query: true,
      max_num_results: 5,
    }),
  });

  const responseText = await response.text();
  console.log("AI Search status:", response.status);
  console.log("AI Search response:", responseText.substring(0, 500));

  if (!response.ok) {
    throw new Error(`AI Search API returned ${response.status}: ${responseText.substring(0, 200)}`);
  }

  return JSON.parse(responseText);
}

// ─── LINE Messaging API ─────────────────────────────────────────

async function replyToLine(replyToken, env, text) {
  // LINE text message limit is 5000 characters
  const truncatedText =
    text.length > 5000 ? text.substring(0, 4990) + "\n..." : text;

  const body = JSON.stringify({
    replyToken: replyToken,
    messages: [
      {
        type: "text",
        text: truncatedText,
      },
    ],
  });

  console.log("📤 LINE Reply body:", body.substring(0, 200));

  const response = await fetch("https://api.line.me/v2/bot/message/reply", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${env.LINE_CHANNEL_ACCESS_TOKEN}`,
    },
    body: body,
  });

  const responseText = await response.text();
  console.log("LINE Reply status:", response.status);
  console.log("LINE Reply response:", responseText);

  if (!response.ok) {
    throw new Error(`LINE Reply failed: ${response.status} - ${responseText}`);
  }

  return response;
}

// ─── Signature Verification ─────────────────────────────────────

async function verifySignature(body, signature, channelSecret) {
  const encoder = new TextEncoder();

  // Import the channel secret as HMAC key
  const key = await crypto.subtle.importKey(
    "raw",
    encoder.encode(channelSecret),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"]
  );

  // Sign the body
  const signatureBuffer = await crypto.subtle.sign(
    "HMAC",
    key,
    encoder.encode(body)
  );

  // Convert to base64
  const computedSignature = btoa(
    String.fromCharCode(...new Uint8Array(signatureBuffer))
  );

  console.log("Expected signature:", computedSignature);
  console.log("Received signature:", signature);

  return computedSignature === signature;
}

// ─── Response Formatting ────────────────────────────────────────

function formatAISearchResponse(result) {
  // AI Search response structure may vary
  console.log("Formatting response, keys:", JSON.stringify(Object.keys(result)));

  if (!result.success && !result.result) {
    return "⚠️ ไม่สามารถค้นหาข้อมูลได้ กรุณาลองใหม่";
  }

  const response = result.result?.response || result.response || "";
  const sources = result.result?.data || result.data || [];

  let reply = `🤖 ${response}`;

  // Append source citations if available
  if (sources.length > 0) {
    reply += "\n\n📚 แหล่งอ้างอิง:";
    sources.forEach((source, i) => {
      const filename =
        source.filename || source.file_name || `เอกสาร ${i + 1}`;
      const score = source.score
        ? ` (${(source.score * 100).toFixed(0)}%)`
        : "";
      reply += `\n${i + 1}. ${filename}${score}`;
    });
  }

  return reply;
}

function formatHelpMessage() {
  return [
    "🤖 LINE AI Search Bot",
    "",
    "พิมพ์คำถามอะไรก็ได้ แล้วบอทจะค้นหาข้อมูลจาก Cloudflare AI Search ให้!",
    "",
    "📌 ตัวอย่าง:",
    '• "สรุปนโยบายบริษัท"',
    '• "วิธีเคลมประกัน"',
    '• "ขั้นตอนการสมัครงาน"',
    "",
    "💡 คำสั่ง:",
    "• /help หรือ ช่วยเหลือ — แสดงข้อความนี้",
  ].join("\n");
}
