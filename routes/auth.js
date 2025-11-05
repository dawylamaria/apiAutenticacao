const express = require('express');
const router = express.Router();
const auth = require('../controllers/authController');
const throttleMe = require('../middlewares/throttle');

router.post('/signup', auth.signup);
router.post('/login', auth.login);
router.post('/request-reset', auth.requestReset);
router.post('/reset-password', auth.resetPassword);
router.post('/recuperar-senha', auth.requestReset);
router.post('/logout', auth.logout);

router.get('/me', throttleMe, auth.me);

module.exports = router;
