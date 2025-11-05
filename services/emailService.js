const nodemailer = require('nodemailer');
require('dotenv').config();

async function sendResetEmail(to, resetLink, token) {
  if (process.env.SMTP_HOST) {
    const transporter = nodemailer.createTransport({
      host: process.env.SMTP_HOST,
      port: parseInt(process.env.SMTP_PORT || '587'),
      secure: false,
      auth: {
        user: process.env.SMTP_USER,
        pass: process.env.SMTP_PASS
      }
    });
    await transporter.sendMail({
      from: process.env.EMAIL_FROM,
      to,
      subject: 'Reset de senha',
      text: `Use este link para resetar sua senha: ${resetLink}`,
      html: `<p>Use este link para resetar sua senha: <a href="${resetLink}">${resetLink}</a></p>`
    });
    return;
  }
  console.log('=== reset email (dev) ===');
  console.log('Para:', to);
  console.log('Link:', resetLink);
  console.log('Token (use em /reset-password):', token);
  console.log('=========================');
}

module.exports = { sendResetEmail };
