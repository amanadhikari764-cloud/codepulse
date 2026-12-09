const B = 'http://localhost:3000/api';
const call = async (m, u, b, t) => {
  const r = await fetch(B + u, {
    method: m,
    headers: { 'content-type': 'application/json', ...(t ? { authorization: 'Bearer ' + t } : {}) },
    body: b ? JSON.stringify(b) : undefined,
  });
  return { s: r.status, j: await r.json().catch(() => ({})) };
};
(async () => {
  let r = await call('POST', '/auth/register', { email: 'dbg' + Date.now() + '@test.dev', password: 'password1' });
  const T = r.j.token;
  const text = 'Binary search is an algorithm that finds the position of a target value within a sorted array. It compares the target with the middle element and discards half of the remaining elements each step. The time complexity of binary search is logarithmic, which makes it far faster than linear search on large inputs. A hash table stores key and value pairs and uses a hash function to compute an index into an array of buckets. Collisions occur when two different keys produce the same index, and they are usually resolved with chaining or open addressing.';
  r = await call('POST', '/generate', { text, n: 6 }, T);
  r = await call('POST', '/sessions', { title: 'T', questions: r.j.questions, dur: 10 }, T);
  const code = r.j.code;
  r = await call('POST', '/join', { code, name: 'Ravi' });
  const id = r.j.sub.id;
  await call('POST', '/subs/' + id + '/event', { k: 'tab' });
  await call('POST', '/join', { code, name: 'Mia' });
  r = await call('GET', '/sessions/' + code + '/subs', null, T);
  console.log(JSON.stringify(r, null, 2));
})();
