const express = require('express');
const bodyParser = require('body-parser');
require('dotenv').config();
const authRoutes = require('./routes/auth');
const globalRateLimit = require('./middlewares/rateLimit');
const errorHandler = require('./middlewares/errorHandler');
const redisClient = require('./redisClient'); 
const db = require('./db'); 

const app = express();
app.use(bodyParser.json());

app.use(globalRateLimit);

app.use('/api/v1/auth', authRoutes);

app.use(errorHandler);

const PORT = process.env.PORT || 3000;
app.listen(PORT, () => {
  console.log(`Auth service rodando na porta ${PORT}`);
});
