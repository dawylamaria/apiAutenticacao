# auth-service

Projeto de autenticação com throttling (Redis), tokens simetricamente criptografados (AES-GCM),
rate-limit global e recuperação de senha segura.

## Como rodar (com Docker)

1. Gere a chave simétrica (32 bytes) e coloque no arquivo `.env` em `TOKEN_ENC_KEY_BASE64`:

   ```bash
   node -e "console.log(require('crypto').randomBytes(32).toString('base64'))"
   ```

2. Suba com docker-compose:
   ```bash
   docker compose up --build
   ```

3. A API ficará disponível em http://localhost:3000

## Rotas principais
- POST /api/v1/auth/signup
- POST /api/v1/auth/login
- GET  /api/v1/auth/me  (throttled)
- POST /api/v1/auth/request-reset
- POST /api/v1/auth/reset-password
- POST /api/v1/auth/logout
