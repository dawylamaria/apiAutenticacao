CREATE TABLE IF NOT EXISTS users (
  id SERIAL PRIMARY KEY,
  email TEXT UNIQUE NOT NULL,
  doc_number TEXT UNIQUE NOT NULL,
  password TEXT NOT NULL,
  user_name TEXT,
  full_name TEXT,
  loggedin BOOLEAN DEFAULT FALSE,
  login_attempts INT DEFAULT 0,
  blocked_until TIMESTAMP,
  created_at TIMESTAMP DEFAULT now(),
  updated_at TIMESTAMP DEFAULT now()
);

CREATE TABLE IF NOT EXISTS tokens (
  id SERIAL PRIMARY KEY,
  id_user INT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  token TEXT UNIQUE NOT NULL,
  created_at TIMESTAMP DEFAULT now()
);
