(async () => {
  const r = await fetch('http://localhost:3000/api/join', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ code: '563775', name: 'Asha' }),
  });
  const j = await r.json();
  console.log(r.status, j.sub && j.sub.name, j.session && j.session.questions && j.session.questions.length, j.error || '');
})();
