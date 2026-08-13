// api/test_cookie.js
import Fastify from 'fastify';
import cookie from '@fastify/cookie';

const app = Fastify();
await app.register(cookie, {
  secret: 'my-cookie-secret',
});

app.get('/set', (req, reply) => {
  reply.setCookie('token', 'my-jwt-value', { signed: true }).send('set');
});

app.get('/get', (req, reply) => {
  reply.send({
    cookies: req.cookies,
    signedCookies: req.signedCookies,
  });
});

const resSet = await app.inject({ method: 'GET', url: '/set' });
const cookieHeader = resSet.headers['set-cookie'];
console.log('Cookie Header:', cookieHeader);

const resGet = await app.inject({
  method: 'GET',
  url: '/get',
  headers: { cookie: cookieHeader },
});
console.log('Cookie values:', resGet.json());
process.exit(0);
