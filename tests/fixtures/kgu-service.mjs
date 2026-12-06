// Contract fixture only. Production adapters and Compose never enable a mock bypass.
import { createServer } from 'node:http';
const requests = [];
createServer(async (request, response) => {
  response.setHeader('Content-Type', 'application/json');
  if (request.url === '/test/requests') { response.end(JSON.stringify(requests)); return; }
  if (request.url === '/test/reset') { requests.length = 0; response.end('{}'); return; }
  if (request.method !== 'POST') { response.end('{}'); return; }
  let data;
  try { let body = ''; for await (const chunk of request) body += chunk; data = JSON.parse(body); }
  catch { response.writeHead(400); response.end('{}'); return; }
  requests.push({ path: request.url, studentId: data.studentId });
  if (data.password !== 'school-password-fixture') { response.writeHead(400); response.end(JSON.stringify({ code: 'AUTHENTICATION_FAIL' })); return; }
  if (data.studentId === '202600004') { response.writeHead(500); response.end(JSON.stringify({ detail: 'upstream-private-detail' })); return; }
  if (request.url === '/v1/students/info') response.end(JSON.stringify({ name: '홍길동', phonenumber: 'DO-NOT-PERSIST', college: 'DO-NOT-PERSIST', department: null, major: null }));
  else if (/\/barun\/programs\/15269\/application$/.test(request.url)) {
    if (data.studentId === '202600006') await new Promise((resolve) => setTimeout(resolve, 1000));
    response.end(JSON.stringify({ applied: data.studentId !== '202600005', status: data.studentId === '202600005' ? null : data.studentId === '202600003' ? '승인대기' : '참여승인' }));
  }
  else { response.writeHead(404); response.end('{}'); }
}).listen(7101, '127.0.0.1');
