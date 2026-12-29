import { Pool } from 'pg';

const pool = new Pool({connectionString: process.env.DATABASE_URL });

// error 사건에 받는 함수가 없으면 Node가 프로세스를 끝낸다. DB가 재시작되거나 연결이 끊기면
// 연결 객체가 error를 내므로, 로그만 남기고 서버는 살려 둔다. 끊긴 연결은 pg가 풀에서 치운다.
//
// 풀 쪽 리스너는 놀고 있는 연결의 오류만 받는다. transaction 도중 빌려 간 연결의 오류는
// 그 연결에 직접 리스너를 달아야 하므로, 풀이 새 연결을 만들 때마다 달아 준다.
pool.on('error', (err) => console.error('idle db client error:', err.message));
pool.on('connect', (client) => {
  client.on('error', (err) => console.error('db client error:', err.message));
});

export default pool;
