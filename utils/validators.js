function validateEmail(email) {
  if (!email) return false;
  const re = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
  return re.test(email);
}

function validatePassword(password) {
  return typeof password === 'string' && password.length >= 6;
}

module.exports = { validateEmail, validatePassword };
