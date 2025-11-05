const db = require('../db');
const bcrypt = require('bcrypt');
const { encryptPayload, decryptToken } = require('../utils/tokenCrypto');
const redisClient = require('../redisClient');
const crypto = require('crypto');
const { sendResetEmail } = require('../services/emailService');
const { validateEmail, validatePassword } = require('../utils/validators');
require('dotenv').config();

const SALT_ROUNDS = parseInt(process.env.BCRYPT_SALT_ROUNDS || '10', 10);
const RESET_TTL = parseInt(process.env.RESET_TOKEN_EXPIRATION_SECONDS || '900', 10);

function formatUserForResponse(user) {
  const { password, ...rest } = user;
  return rest;
}

async function signup(req, res) {
  const { email, doc_number, password, user_name = null, full_name = null } = req.body;
  if (!email || !doc_number || !password)
    return res.status(400).json({ message: 'email, doc_number e password são obrigatórios' });
  if (!validateEmail(email) || !validatePassword(password))
    return res.status(400).json({ message: 'dados inválidos' });

  try {
    const hashed = await bcrypt.hash(password, SALT_ROUNDS);
    const insertUser = `
      INSERT INTO users (email, doc_number, password, user_name, full_name)
      VALUES ($1, $2, $3, $4, $5)
      RETURNING *
    `;
    const result = await db.query(insertUser, [email, doc_number, hashed, user_name, full_name]);
    const user = result.rows[0];

    const token = encryptPayload({ id: user.id, email: user.email, ts: Date.now() });
    await db.query('INSERT INTO tokens (id_user, token) VALUES ($1, $2)', [user.id, token]);
    await db.query('UPDATE users SET loggedin = true WHERE id = $1', [user.id]);

    return res.status(201).json({ token });
  } catch (err) {
    if (err.code === '23505')
      return res.status(409).json({ message: 'email ou document já cadastrado' });
    console.error(err);
    return res.status(500).json({ message: 'erro no servidor' });
  }
}

async function login(req, res) {
  const { login, password } = req.body;
  if (!login || !password)
    return res.status(400).json({ message: 'login e password são obrigatórios' });

  try {
    const result = await db.query('SELECT * FROM users WHERE email = $1', [login]);
    if (result.rowCount === 0)
      return res.status(404).json({ message: 'email não encontrado' });

    const user = result.rows[0];
    const now = new Date();
    const blockedUntil = user.blocked_until ? new Date(user.blocked_until) : null;
    if (blockedUntil && now < blockedUntil) {
      const localTime = new Date(blockedUntil).toLocaleString("pt-BR", { timeZone: "America/Sao_Paulo" });
      return res.status(403).json({ message: `Conta bloqueada até ${localTime}` });
    }

    const valid = await bcrypt.compare(password, user.password);
    if (!valid) {
      let attempts = (user.login_attempts || 0) + 1;
      let newBlocked = null;
      if (attempts >= 3) {
        newBlocked = new Date(Date.now() + 10 * 60 * 1000);
        attempts = 0;
      }
      await db.query('UPDATE users SET login_attempts = $1, blocked_until = $2 WHERE id = $3', [attempts, newBlocked, user.id]);
      return res.status(401).json({ message: 'senha incorreta' });
    }

    await db.query('UPDATE users SET login_attempts = 0, blocked_until = NULL, loggedin = true WHERE id = $1', [user.id]);

    const token = encryptPayload({ id: user.id, email: user.email, ts: Date.now() });
    await db.query('DELETE FROM tokens WHERE id_user = $1', [user.id]);
    await db.query('INSERT INTO tokens (id_user, token) VALUES ($1, $2)', [user.id, token]);

    return res.status(200).json({ token });
  } catch (err) {
    console.error(err);
    return res.status(500).json({ message: 'erro no servidor' });
  }
}

function extractTokenFromHeader(req) {
  const h = req.headers['authorization'];
  if (!h) return null;
  const parts = h.split(' ');
  if (parts.length === 2 && parts[0] === 'SDWork') return parts[1];
  return null;
}

async function me(req, res) {
  const tokenStr = extractTokenFromHeader(req);
  if (!tokenStr) return res.status(400).json({ message: 'token ausente' });

  try {
    const tokenRow = await db.query('SELECT * FROM tokens WHERE token = $1', [tokenStr]);
    if (tokenRow.rowCount === 0) return res.status(400).json({ message: 'token não existe' });

    let payload;
    try {
      payload = decryptToken(tokenStr);
    } catch (err) {
      return res.status(401).json({ message: 'token inválido' });
    }

    const userResult = await db.query('SELECT id, email, doc_number, user_name, full_name, loggedin, created_at, updated_at FROM users WHERE id = $1', [payload.id]);
    if (userResult.rowCount === 0) return res.status(404).json({ message: 'usuário não encontrado' });

    return res.status(200).json({ user: userResult.rows[0] });
  } catch (err) {
    console.error(err);
    return res.status(500).json({ message: 'erro no servidor' });
  }
}

async function requestReset(req, res) {
  const { email } = req.body;
  if (!email) return res.status(400).json({ message: 'email obrigatório' });

  try {
    const result = await db.query('SELECT id FROM users WHERE email = $1', [email]);
    if (result.rowCount === 0) {
      return res.status(200).json({ message: 'Se o email existir, você receberá instruções.' });
    }

    const userId = result.rows[0].id;
    const token = crypto.randomBytes(32).toString('hex'); // token a ser enviado
    const tokenHash = crypto.createHash('sha256').update(token).digest('hex');

    await redisClient.setEx(`pwdreset:${tokenHash}`, RESET_TTL, String(userId));

    const resetLink = `https://seuapp.com/reset-password?token=${token}`;

    console.log('\n🔐 TOKEN DE TESTE PARA RESET DE SENHA:', token);
    console.log('⏳ Tempo de expiração (segundos):', RESET_TTL, '\n');

    await sendResetEmail(email, resetLink, token);

    return res.status(200).json({ message: 'Se o email existir, você receberá instruções.' });
  } catch (err) {
    console.error(err);
    return res.status(500).json({ message: 'erro no servidor' });
  }
}

async function resetPassword(req, res) {
  const { token, new_password } = req.body;
  if (!token || !new_password)
    return res.status(400).json({ message: 'token e new_password são obrigatórios' });
  if (!validatePassword(new_password))
    return res.status(400).json({ message: 'senha inválida' });

  try {
    const tokenHash = crypto.createHash('sha256').update(token).digest('hex');
    const key = `pwdreset:${tokenHash}`;
    const userId = await redisClient.get(key);
    if (!userId)
      return res.status(400).json({ message: 'token inválido ou expirado' });

    const hashed = await bcrypt.hash(new_password, SALT_ROUNDS);
    await db.query('UPDATE users SET password = $1, updated_at = NOW() WHERE id = $2', [hashed, userId]);

    await db.query('DELETE FROM tokens WHERE id_user = $1', [userId]);
    await redisClient.del(key);

    return res.status(200).json({ message: 'senha atualizada com sucesso' });
  } catch (err) {
    console.error(err);
    return res.status(500).json({ message: 'erro no servidor' });
  }
}

async function logout(req, res) {
  const token = extractTokenFromHeader(req);
  if (!token) return res.status(400).json({ message: 'token ausente' });
  try {
    const tokenResult = await db.query('SELECT * FROM tokens WHERE token = $1', [token]);
    if (tokenResult.rowCount === 0) return res.status(400).json({ message: 'token não existe' });

    const tokenRow = tokenResult.rows[0];
    await db.query('UPDATE users SET loggedin = false WHERE id = $1', [tokenRow.id_user]);
    await db.query('DELETE FROM tokens WHERE id = $1', [tokenRow.id]);

    return res.status(200).json({ message: 'logout realizado' });
  } catch (err) {
    console.error(err);
    return res.status(500).json({ message: 'erro no servidor' });
  }
}

module.exports = { signup, login, me, requestReset, resetPassword, logout };
