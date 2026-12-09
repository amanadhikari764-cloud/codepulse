(async () => {
  const login = await fetch('http://localhost:3000/api/auth/login', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ email: 'teacher@codepulse.local', password: 'CodePulse123!' }),
  });
  const { token } = await login.json();
  const text = 'Binary search is an algorithm that finds the position of a target value within a sorted array. It compares the target with the middle element and discards half of the remaining elements each step. The time complexity of binary search is logarithmic, which makes it far faster than linear search on large inputs. A hash table stores key and value pairs and uses a hash function to compute an index into an array of buckets. Collisions occur when two different keys produce the same index, and they are usually resolved with chaining or open addressing.';
  const g = await fetch('http://localhost:3000/api/generate', {
    method: 'POST',
    headers: { 'content-type': 'application/json', authorization: 'Bearer ' + token },
    body: JSON.stringify({ text, n: 4 }),
  });
  const gj = await g.json();
  const p = await fetch('http://localhost:3000/api/sessions', {
    method: 'POST',
    headers: { 'content-type': 'application/json', authorization: 'Bearer ' + token },
    body: JSON.stringify({ title: 'Live demo', questions: gj.questions, dur: 60 }),
  });
  const pj = await p.json();
  console.log(p.status, pj.code || pj.error);
})();
