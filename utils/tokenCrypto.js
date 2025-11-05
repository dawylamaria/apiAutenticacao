const crypto = require('crypto');
require('dotenv').config();

const KEY = Buffer.from(process.env.TOKEN_ENC_KEY_BASE64 || '', 'base64'); 

if (!KEY || KEY.length !== 32) {
  console.warn('TOKEN_ENC_KEY_BASE64 inválido — gere uma chave de 32 bytes base64');
}

function encryptPayload(obj) {
  const iv = crypto.randomBytes(12); 
  const cipher = crypto.createCipheriv('aes-256-gcm', KEY, iv);
  const plaintext = JSON.stringify(obj);
  const ciphertext = Buffer.concat([cipher.update(plaintext, 'utf8'), cipher.final()]);
  const authTag = cipher.getAuthTag();
  return Buffer.concat([iv, authTag, ciphertext]).toString('base64');
}

function decryptToken(tokenStr) {
  try {
    const buf = Buffer.from(tokenStr, 'base64');
    const iv = buf.slice(0, 12);
    const authTag = buf.slice(12, 28);
    const ciphertext = buf.slice(28);
    const decipher = crypto.createDecipheriv('aes-256-gcm', KEY, iv);
    decipher.setAuthTag(authTag);
    const plaintext = Buffer.concat([decipher.update(ciphertext), decipher.final()]).toString('utf8');
    return JSON.parse(plaintext);
  } catch (err) {
    throw new Error('Token inválido ou corrompido');
  }
}

module.exports = { encryptPayload, decryptToken };
