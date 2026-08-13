// api/test_jwt.js
import Fastify from 'fastify';
import cookie from '@fastify/cookie';
import jwt from '@fastify/jwt';

const app = Fastify();
const COOKIE_SECRET = 'my-cookie-secret';
const JWT_SECRET = 'my-jwt-secret';

await app.register(cookie, {
  secret: COOKIE_SECRET,
});

await app.register(jwt, {
  secret: JWT_SECRET,
  cookie: {
    cookieName: 'token',
    signed: true,
  },
});

app.get('/set', (req, reply) => {
  const token = app.jwt.sign({ user: 'bob' });
  reply.setCookie('token', token, { signed: true }).send({ token });
});

app.get('/get', async (req, reply) => {
  try {
    // This is the code from server.js:
    const tokenFromCookie = req.cookies.token;
    console.log('Raw cookie token:', tokenFromCookie);
    
    // Attempt verification
    const decoded = await req.jwtVerify(tokenFromCookie);
    reply.send({ success: true, decoded });
  } catch (err) {
    reply.send({ success: false, error: err.message });
  }
});

const resSet = await app.inject({ method: 'GET', url: '/set' });
const cookieHeader = resSet.headers['set-cookie'];
const token = resSet.json().token;
console.log('Generated JWT:', token);

const resGet = await app.inject({
  method: 'GET',
  url: '/get',
  headers: { cookie: cookieHeader },
});
console.log('Get result:', resGet.json());
process.exit(0);
