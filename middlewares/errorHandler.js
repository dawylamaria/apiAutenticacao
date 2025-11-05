function errorHandler(err, req, res, next) {
  console.error(err);
  res.status(500).json({ message: 'Erro interno' });
}

module.exports = errorHandler;
