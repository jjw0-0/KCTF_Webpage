// Checked
/**
 * 헬스체크 API 엔드포인트
 * 애플리케이션과 데이터베이스의 Connection을 확인
 * 경로: GET /api/health
 */
import { NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { isStorageReady } from '@/lib/server-bootstrap';

export async function GET() {
  try {
    if (!isStorageReady()) return NextResponse.json({ status: 'initializing' }, { status: 503 });
    // Check database connection
    await prisma.$queryRaw`SELECT 1`;

    return NextResponse.json({
      status: 'healthy',
      timestamp: new Date().toISOString(),
      database: 'connected',
    });
  } catch (error) {
    console.error('Health check database query failed.', error);
    return NextResponse.json(
      {
        status: 'unhealthy',
        timestamp: new Date().toISOString(),
        database: 'disconnected',
      },
      { status: 503 }
    );
  }
}
