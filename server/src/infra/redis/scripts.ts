/**
 * Lua scripts executed atomically by Redis. Redis runs one script at a time, so every
 * check-then-write below is race-free across any number of API replicas.
 *
 * Key layout (hash tag keeps all keys of a sale on one cluster slot):
 *   meta    HASH  startsAt, endsAt, totalStock (epoch ms)
 *   stock   INT   units left
 *   buyers  HASH  userId -> securedAt (epoch ms)
 *   phones  HASH  phoneHash -> userId (one booking per phone)
 *   buyerPhones HASH userId -> phoneHash (to free the phone on release)
 *   claimed SET   buyers whose order the worker has taken ownership of
 *   published SET buyers whose order message reached the queue
 */

const NOW_MS = `
local t = redis.call('TIME')
local now = tonumber(t[1]) * 1000 + math.floor(tonumber(t[2]) / 1000)
`;

/**
 * KEYS: meta, stock, buyers, claimed, phones, buyerPhones[, published]
 * ARGV: startsAt, endsAt, totalStock, stockLeft, then (userId, phoneHash) pairs
 */
const SEED_BODY = `
redis.call('HSET', KEYS[1], 'startsAt', ARGV[1], 'endsAt', ARGV[2], 'totalStock', ARGV[3])
redis.call('SET', KEYS[2], ARGV[4])
for i = 5, #ARGV, 2 do
  local user, phone = ARGV[i], ARGV[i + 1]
  redis.call('HSET', KEYS[3], user, now)
  redis.call('SADD', KEYS[4], user)
  redis.call('HSET', KEYS[5], phone, user)
  redis.call('HSET', KEYS[6], user, phone)
end
`;

export const INIT_SCRIPT = `${NOW_MS}
if redis.call('EXISTS', KEYS[1]) == 1 then return 'ALREADY_INITIALIZED' end
${SEED_BODY}
return 'INITIALIZED'`;

export const FORCE_RESET_SCRIPT = `${NOW_MS}
redis.call('DEL', KEYS[1], KEYS[2], KEYS[3], KEYS[4], KEYS[5], KEYS[6], KEYS[7])
${SEED_BODY}
return 'INITIALIZED'`;

/** KEYS: meta, stock, buyers, phones, buyerPhones. ARGV: userId, phoneHash */
export const PURCHASE_SCRIPT = `${NOW_MS}
local window = redis.call('HMGET', KEYS[1], 'startsAt', 'endsAt')
if not window[1] then return 'NOT_INITIALIZED' end
if now < tonumber(window[1]) then return 'NOT_STARTED' end
if now >= tonumber(window[2]) then return 'ENDED' end
if redis.call('HEXISTS', KEYS[3], ARGV[1]) == 1 then return 'ALREADY_PURCHASED' end
if redis.call('HEXISTS', KEYS[4], ARGV[2]) == 1 then return 'ALREADY_PURCHASED' end
if tonumber(redis.call('GET', KEYS[2]) or '0') <= 0 then return 'SOLD_OUT' end
redis.call('DECR', KEYS[2])
redis.call('HSET', KEYS[3], ARGV[1], now)
redis.call('HSET', KEYS[4], ARGV[2], ARGV[1])
redis.call('HSET', KEYS[5], ARGV[1], ARGV[2])
return 'SECURED'`;

/** KEYS: stock, buyers, claimed, phones, buyerPhones. ARGV: userId */
export const RELEASE_SCRIPT = `
if redis.call('SISMEMBER', KEYS[3], ARGV[1]) == 1 then return 'CLAIMED' end
if redis.call('HDEL', KEYS[2], ARGV[1]) == 0 then return 'NOT_A_BUYER' end
local phone = redis.call('HGET', KEYS[5], ARGV[1])
if phone then
  redis.call('HDEL', KEYS[4], phone)
  redis.call('HDEL', KEYS[5], ARGV[1])
end
redis.call('INCR', KEYS[1])
return 'RELEASED'`;

/** KEYS: buyers, claimed. ARGV: userId */
export const CLAIM_SCRIPT = `
if redis.call('HEXISTS', KEYS[1], ARGV[1]) == 0 then return 'NOT_A_BUYER' end
redis.call('SADD', KEYS[2], ARGV[1])
return 'CLAIMED'`;

/** KEYS: meta, stock. Returns { startsAt, endsAt, totalStock, stockLeft, now } or nil. */
export const SNAPSHOT_SCRIPT = `${NOW_MS}
local meta = redis.call('HMGET', KEYS[1], 'startsAt', 'endsAt', 'totalStock')
if not meta[1] then return nil end
return { meta[1], meta[2], meta[3], redis.call('GET', KEYS[2]) or '0', tostring(now) }`;
