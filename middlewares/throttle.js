const redisClient = require('../redisClient');
require('dotenv').config();

const LIMIT = parseInt(process.env.THROTTLE_LIMIT || '5', 10);
const WINDOW = parseInt(process.env.THROTTLE_WINDOW_SECONDS || '60', 10);

function extractTokenFromHeader(req) {
  const h = req.headers['authorization'];
  if (!h) return null;
  const parts = h.split(' ');
  if (parts.length === 2 && parts[0] === 'SDWork') return parts[1];
  return null;
}

async function throttleMe(req, res, next) {
  try {
    const token = extractTokenFromHeader(req);
    const key = token ? `throttle:token:${token}` : `throttle:ip:${req.ip}`;
    const count = await redisClient.incr(key);
    if (count === 1) await redisClient.expire(key, WINDOW);
    if (count > LIMIT) {
      const ttl = await redisClient.ttl(key);
      return res.status(429).json({
        message: `Limite de requisições atingido. Tente novamente em ${ttl > 0 ? ttl : WINDOW} segundos.`
      });
    }
    return next();
  } catch (err) {
    console.error('Throttle error:', err);
    return next();
  }
}

module.exports = throttleMe;
