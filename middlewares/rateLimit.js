const redisClient = require('../redisClient');
require('dotenv').config();

const GLOBAL_LIMIT = parseInt(process.env.GLOBAL_RATE_LIMIT || '100', 10);
const GLOBAL_WINDOW = parseInt(process.env.GLOBAL_RATE_WINDOW_SECONDS || '60', 10);

async function globalRateLimit(req, res, next) {
  try {
    const key = `ratelimit:ip:${req.ip}`;
    const count = await redisClient.incr(key);
    if (count === 1) await redisClient.expire(key, GLOBAL_WINDOW);
    if (count > GLOBAL_LIMIT) {
      const ttl = await redisClient.ttl(key);
      return res.status(429).json({
        message: `Taxa de requisições excedida. Tente novamente em ${ttl > 0 ? ttl : GLOBAL_WINDOW} segundos.`
      });
    }
    next();
  } catch (err) {
    console.error('RateLimit error:', err);
    next();
  }
}

module.exports = globalRateLimit;
