const { createClient } = require('redis');
require('dotenv').config();

const client = createClient({
  url: process.env.REDIS_URL || 'redis://localhost:6379'
});

client.on('error', (err) => console.error('Redis Error:', err));
(async () => {
  try {
    await client.connect();
    console.log('Redis conectado');
  } catch (e) {
    console.error('Erro conectando Redis', e);
  }
})();

module.exports = client;
