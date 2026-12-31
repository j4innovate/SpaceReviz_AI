const db = require('../db');

// Must match Backend/agent/app/agents/layout_agent.py
const GENERATE_MAX_OUTPUT_TOKENS = 1500;
const REVISE_MAX_OUTPUT_TOKENS = 2048;
const DEFAULT_MAX_ATTEMPTS = 3;
const CLAUDE_SDK_MAX_RETRIES = 1;

// Conservative prompt estimation constants (~3 chars/token + 25% safety margin)
const CHARS_PER_TOKEN = 3;
const INPUT_SAFETY_MARGIN = 1.25;
const GENERATE_STATIC_OVERHEAD_CHARS = 3200; // system prompt + target JSON schema
const REVISE_STATIC_OVERHEAD_CHARS = 800; // system prompt + XML wrappers
const FEEDBACK_BUFFER_CHARS_PER_RETRY = 1200; // worst-case validation feedback on retries

// Backwards-compatible defaults (used only when callers omit payload context)
const DEFAULT_RESERVE_GENERATE = estimateGenerateReservation({
  room: {},
  openings: [],
  preferences: {},
});
const DEFAULT_RESERVE_REVISE = estimateReviseReservation({
  parentLayout: {},
  instruction: '',
});

function _estimateTokensFromChars(charCount) {
  return Math.ceil((Math.max(0, charCount) / CHARS_PER_TOKEN) * INPUT_SAFETY_MARGIN);
}

/**
 * Estimate worst-case total tokens for /generate-layout from actual payload size.
 * Formula: (estimated_input + max_tokens) * max_attempts * (1 + sdk_retries)
 */
function estimateGenerateReservation({
  room = {},
  openings = [],
  preferences = {},
  maxAttempts = DEFAULT_MAX_ATTEMPTS,
  sdkRetries = CLAUDE_SDK_MAX_RETRIES,
  maxOutputTokens = GENERATE_MAX_OUTPUT_TOKENS,
} = {}) {
  const payloadChars = JSON.stringify({ room, openings, preferences }).length;
  const feedbackChars = Math.max(0, maxAttempts - 1) * FEEDBACK_BUFFER_CHARS_PER_RETRY;
  const estInputTokens = _estimateTokensFromChars(
    GENERATE_STATIC_OVERHEAD_CHARS + payloadChars + feedbackChars
  );
  return Math.ceil((estInputTokens + maxOutputTokens) * maxAttempts * (1 + sdkRetries));
}

/**
 * Estimate worst-case total tokens for /revise-layout from actual layout & instruction size.
 * Formula: (estimated_input + max_tokens) * 1 * (1 + sdk_retries)
 */
function estimateReviseReservation({
  parentLayout = {},
  instruction = '',
  sdkRetries = CLAUDE_SDK_MAX_RETRIES,
  maxOutputTokens = REVISE_MAX_OUTPUT_TOKENS,
} = {}) {
  const payloadChars = JSON.stringify(parentLayout).length + String(instruction || '').length;
  const estInputTokens = _estimateTokensFromChars(REVISE_STATIC_OVERHEAD_CHARS + payloadChars);
  return Math.ceil((estInputTokens + maxOutputTokens) * (1 + sdkRetries));
}

/**
 * Atomically reserve worst-case AI tokens for an active organisation.
 * Rejects with 429 if tokens_used + reserve would exceed token_limit.
 */
async function reserveTokenBudget(organisationId, estimatedTokens) {
  const reserve = Math.max(1, Math.floor(Number(estimatedTokens) || DEFAULT_RESERVE_GENERATE));
  const updateRes = await db.query(
    `UPDATE organisations
     SET tokens_used = tokens_used + $1
     WHERE id = $2
       AND is_active = TRUE
       AND tokens_used + $1 <= token_limit
     RETURNING id, token_limit, tokens_used`,
    [reserve, organisationId]
  );

  if (updateRes.rows.length > 0) {
    return {
      ok: true,
      reserved: reserve,
      organisation: updateRes.rows[0],
    };
  }

  const checkRes = await db.query(
    'SELECT is_active, token_limit, tokens_used FROM organisations WHERE id = $1',
    [organisationId]
  );
  if (checkRes.rows.length === 0 || !checkRes.rows[0].is_active) {
    return { ok: false, status: 403, error: 'ORGANISATION_INACTIVE' };
  }

  return {
    ok: false,
    status: 429,
    error: 'TOKEN_LIMIT_EXCEEDED',
    tokenLimit: Number(checkRes.rows[0].token_limit),
    tokensUsed: Number(checkRes.rows[0].tokens_used),
  };
}

/**
 * Reconcile a prior reservation with the actual token count returned by the AI provider.
 * NEVER clamps actual usage to token_limit — always records real usage and warns if actual > reserved.
 */
async function reconcileTokenBudget(organisationId, reservedTokens, actualTokens) {
  const reserved = Math.max(0, Math.floor(Number(reservedTokens) || 0));
  const actual = Math.max(0, Math.floor(Number(actualTokens) || 0));
  if (actual > reserved) {
    console.warn(
      `[budget] actual token usage (${actual}) exceeded reservation (${reserved}) for org ${organisationId}`
    );
  }
  const delta = actual - reserved;
  if (delta === 0) return;
  await db.query(
    'UPDATE organisations SET tokens_used = GREATEST(0, tokens_used + $1) WHERE id = $2',
    [delta, organisationId]
  );
}

/**
 * Release a prior reservation ONLY when it is certain Claude was not called.
 */
async function releaseTokenBudget(organisationId, reservedTokens) {
  const release = Math.max(0, Math.floor(Number(reservedTokens) || 0));
  if (release === 0) return;
  await db.query(
    'UPDATE organisations SET tokens_used = GREATEST(0, tokens_used - $1) WHERE id = $2',
    [release, organisationId]
  );
}

module.exports = {
  GENERATE_MAX_OUTPUT_TOKENS,
  REVISE_MAX_OUTPUT_TOKENS,
  DEFAULT_MAX_ATTEMPTS,
  CLAUDE_SDK_MAX_RETRIES,
  DEFAULT_RESERVE_GENERATE,
  DEFAULT_RESERVE_REVISE,
  estimateGenerateReservation,
  estimateReviseReservation,
  reserveTokenBudget,
  reconcileTokenBudget,
  releaseTokenBudget,
};
