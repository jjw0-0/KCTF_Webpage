// Checked
import type { DefaultSession } from 'next-auth';

declare module 'next-auth' {
  interface User {
    masterCredentialVersion?: string;
    role: 'ADMIN' | 'USER' | 'GHOST';
    username: string;
  }

  interface Session {
    user: {
      id: string;
      role: 'ADMIN' | 'USER' | 'GHOST';
      username: string;
      registrationStatus: 'PENDING' | 'APPROVED' | 'REJECTED' | 'REVOKED';
    } & DefaultSession['user'];
  }
}

declare module 'next-auth/jwt' {
  interface JWT {
    masterCredentialVersion?: string;
    id: string;
    role: 'ADMIN' | 'USER' | 'GHOST';
    username: string;
    registrationStatus: 'PENDING' | 'APPROVED' | 'REJECTED' | 'REVOKED';
  }
}
