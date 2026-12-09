const email = 'teacher@codepulse.local';
const password = 'CodePulse123!';
(async () => {
  const r = await fetch('http://localhost:3000/api/auth/register', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ email, password }),
  });
  const j = await r.json();
  console.log(r.status, j.token ? 'registered' : j.error || j);
  if (!j.token) {
    const l = await fetch('http://localhost:3000/api/auth/login', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ email, password }),
    });
    const lj = await l.json();
    console.log('login', l.status, lj.token ? 'ok' : lj.error || lj);
  }
})();
