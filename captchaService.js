const svgCaptcha = require('svg-captcha');

function generateCaptcha(req) {
  const captcha = svgCaptcha.create({
    size: 4,
    ignoreChars: '0o1ilI',
    noise: 2,
    color: true,
    background: '#f0f0f0'
  });
  req.session.captcha = captcha.text.toLowerCase();
  return { data: captcha.data };
}

function verifyCaptcha(req, input) {
  const stored = req.session.captcha;
  delete req.session.captcha;
  if (!stored || !input) return false;
  return stored === input.toLowerCase();
}

module.exports = { generateCaptcha, verifyCaptcha };
