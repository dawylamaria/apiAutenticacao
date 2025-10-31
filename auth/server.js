const express = require('express');
const bodyParser = require('body-parser');
const db = require('./db');
const redisClient = require('./redisClient'); 
require('dotenv').config();

const app = express();
app.use(bodyParser.json());

const PORT = process.env.PORT || 3000;


function generateToken(email, doc) {
  return Buffer.from(`${email}:${doc}`).toString('base64');
}

function extractTokenFromHeader(req) {
  const h = req.headers['authorization'];
  if (!h) return null;
  const parts = h.split(' ');
  if (parts.length === 2 && parts[0] === 'SDWork') return parts[1];
  return null;
}


const THROTTLE_LIMIT = parseInt(process.env.THROTTLE_LIMIT || '5', 10); 
const THROTTLE_WINDOW = parseInt(process.env.THROTTLE_WINDOW_SECONDS || '60', 10); 

async function throttleMe(req, res, next) {
  try {
    const token = extractTokenFromHeader(req);
    const key = token ? `throttle:token:${token}` : `throttle:ip:${req.ip}`;

    const count = await redisClient.incr(key);

    if (count === 1) {
      await redisClient.expire(key, THROTTLE_WINDOW);
    }

    if (count > THROTTLE_LIMIT) {
      const ttl = await redisClient.ttl(key);
      return res.status(429).json({
        message: `Limite de requisições atingido. Tente novamente em ${ttl > 0 ? ttl : THROTTLE_WINDOW} segundos.`,
      });
    }

    return next();
  } catch (err) {
    console.error('Erro no throttling (Redis):', err);
    return next();
  }
}


app.post('/api/v1/auth/signup', async (req, res) => {
  const { email, doc_number, password, user_name = null, full_name = null } = req.body;

  if (!email || !doc_number || !password) {
    return res.status(400).json({ message: 'email, doc_number e password são obrigatórios' });
  }

  try {
    const insertUser = `
      INSERT INTO users (email, doc_number, password, user_name, full_name)
      VALUES ($1, $2, $3, $4, $5)
      RETURNING *
    `;
    const result = await db.query(insertUser, [email, doc_number, password, user_name, full_name]);
    const user = result.rows[0];

    const token = generateToken(email, doc_number);

    await db.query('INSERT INTO tokens (id_user, token) VALUES ($1, $2)', [user.id, token]);
    await db.query('UPDATE users SET loggedin = true WHERE id = $1', [user.id]);

    return res.status(201).json({ token });
  } catch (err) {
    if (err.code === '23505') {
      return res.status(409).json({ message: 'email ou document já cadastrado' });
    }
    console.error(err);
    return res.status(500).json({ message: 'erro no servidor' });
  }
});

app.post('/api/v1/auth/login', async (req, res) => {
  const { login, password } = req.body;

  if (!login || !password) {
    return res.status(400).json({ message: 'login e password são obrigatórios' });
  }

  try {
    const result = await db.query('SELECT * FROM users WHERE email = $1', [login]);
    if (result.rowCount === 0) {
      return res.status(404).json({ message: 'email não encontrado' });
    }

    const user = result.rows[0];
    const now = new Date();

    const attempts = user.login_attempts || 0;
    const blockedUntil = user.blocked_until ? new Date(user.blocked_until) : null;

    if (blockedUntil && now < blockedUntil) {
      const localTime = new Date(blockedUntil).toLocaleString("pt-BR", { timeZone: "America/Sao_Paulo" });
      return res.status(403).json({
        message: `Conta bloqueada até ${localTime}`,
      });
    }

    if (user.password !== password) {
      let newAttempts = attempts + 1;
      let newBlockedUntil = null;

      if (newAttempts >= 3) {
        newBlockedUntil = new Date(Date.now() + 10 * 60 * 1000); 
        newAttempts = 0;
      }

      await db.query(
        'UPDATE users SET login_attempts = $1, blocked_until = $2 WHERE id = $3',
        [newAttempts, newBlockedUntil, user.id]
      );

      return res.status(401).json({ message: 'senha incorreta' });
    }

    await db.query(
      'UPDATE users SET login_attempts = 0, blocked_until = NULL, loggedin = true WHERE id = $1',
      [user.id]
    );

    const token = generateToken(user.email, user.doc_number);

    await db.query('DELETE FROM tokens WHERE id_user = $1', [user.id]);
    await db.query('INSERT INTO tokens (id_user, token) VALUES ($1, $2)', [user.id, token]);

    return res.status(200).json({ token });
  } catch (err) {
    console.error(err);
    return res.status(500).json({ message: 'erro no servidor' });
  }
});

app.post('/api/v1/auth/recuperar-senha', async (req, res) => {
  const { document, email, new_password } = req.body;

  if (!document || !email || !new_password) {
    return res.status(400).json({ message: 'document, email e new_password são obrigatórios' });
  }

  try {
    const result = await db.query('SELECT * FROM users WHERE doc_number = $1 AND email = $2', [
      document,
      email,
    ]);

    if (result.rowCount === 0) {
      return res
        .status(404)
        .json({ message: 'dados não encontrados ou não pertencem à mesma pessoa' });
    }

    const user = result.rows[0];

    await db.query('UPDATE users SET password = $1, updated_at = NOW() WHERE id = $2', [
      new_password,
      user.id,
    ]);

    const token = generateToken(user.email, user.doc_number);
    await db.query('DELETE FROM tokens WHERE id_user = $1', [user.id]);
    await db.query('INSERT INTO tokens (id_user, token) VALUES ($1, $2)', [user.id, token]);
    await db.query('UPDATE users SET loggedin = true WHERE id = $1', [user.id]);

    return res.status(200).json({ token });
  } catch (err) {
    console.error(err);
    return res.status(500).json({ message: 'erro no servidor' });
  }
});

app.post('/api/v1/auth/logout', async (req, res) => {
  const token = extractTokenFromHeader(req);

  if (!token) return res.status(400).json({ message: 'token ausente' });

  try {
    const tokenResult = await db.query('SELECT * FROM tokens WHERE token = $1', [token]);
    if (tokenResult.rowCount === 0) {
      return res.status(400).json({ message: 'token não existe' });
    }

    const tokenRow = tokenResult.rows[0];
    await db.query('UPDATE users SET loggedin = false WHERE id = $1', [tokenRow.id_user]);
    await db.query('DELETE FROM tokens WHERE id = $1', [tokenRow.id]);

    return res.status(200).json({ message: 'logout realizado' });
  } catch (err) {
    console.error(err);
    return res.status(500).json({ message: 'erro no servidor' });
  }
});


app.get('/api/v1/auth/me', throttleMe, async (req, res) => {
  const token = extractTokenFromHeader(req);

  if (!token) return res.status(400).json({ message: 'token ausente' });

  try {
    const tokenResult = await db.query('SELECT * FROM tokens WHERE token = $1', [token]);
    if (tokenResult.rowCount === 0) {
      return res.status(400).json({ message: 'token não existe' });
    }

    const id_user = tokenResult.rows[0].id_user;
    const userResult = await db.query(
      'SELECT id, email, doc_number, password, user_name, full_name, loggedin, created_at, updated_at FROM users WHERE id = $1',
      [id_user]
    );

    if (userResult.rowCount === 0) {
      return res.status(404).json({ message: 'usuário não encontrado' });
    }

    return res.status(200).json({ user: userResult.rows[0] });
  } catch (err) {
    console.error(err);
    return res.status(500).json({ message: 'erro no servidor' });
  }
});

app.listen(PORT, () => {
  console.log(`Auth service rodando na porta ${PORT}`);
});
