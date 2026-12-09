(async () => {
  const login = await fetch('http://localhost:3000/api/auth/login', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ email: 'teacher@codepulse.local', password: 'CodePulse123!' }),
  });
  const lj = await login.json();
  console.log('login', login.status, lj.token ? 'ok' : lj.error);
  if (!lj.token) return;
  const s = await fetch('http://localhost:3000/api/sessions', { headers: { authorization: 'Bearer ' + lj.token } });
  const sj = await s.json();
  const list = (sj.sessions || []).map(x => x.code + ' ' + x.title + ' open=' + x.open);
  console.log('sessions', list.join(' | ') || '(none)');
})();
