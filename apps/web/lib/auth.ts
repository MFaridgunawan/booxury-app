import NextAuth from 'next-auth';
import Credentials from 'next-auth/providers/credentials';

const API_URL = process.env.NEXTAUTH_API_URL ?? 'http://localhost:3001';
const normalizeRole = (role?: string | null) => (role ?? '').toString().trim().toLowerCase();

export const { handlers, signIn, signOut, auth } = NextAuth({
  secret: process.env.AUTH_SECRET ?? process.env.NEXTAUTH_SECRET ?? 'booxury-dev-secret-change-in-production',
  providers: [
    Credentials({
      name: 'credentials',
      credentials: {
        email: { label: 'Email', type: 'email' },
        password: { label: 'Password', type: 'password' },
      },
      async authorize(credentials) {
        if (!credentials?.email || !credentials?.password) return null;
        try {
          const res = await fetch(`${API_URL}/api/auth/login`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              email: credentials.email,
              password: credentials.password,
            }),
          });
          if (!res.ok) return null;
          const data = await res.json() as {
            user: { id: string; email: string; name: string; role: string };
            token?: string;
          };
          return {
            id: data.user.id,
            email: data.user.email,
            name: data.user.name,
            role: normalizeRole(data.user.role),
            token: data.token,
          };
        } catch {
          return null;
        }
      },
    }),
  ],
  callbacks: {
    jwt({ token, user }) {
      if (user) {
        token.id = user.id;
        token.role = normalizeRole((user as { role?: string }).role);
        const fastifyToken = (user as { token?: string }).token;
        if (fastifyToken) token.fastifyToken = fastifyToken;
      }
      return token;
    },
    session({ session, token }) {
      const fastifyToken = (token as { fastifyToken?: string }).fastifyToken ?? '';

      if (session.user) {
        session.user.id = token.id as string;
        (session.user as { role?: string }).role = normalizeRole(token.role as string);
        (session.user as { token?: string }).token = fastifyToken;
      }

      (session as { token?: string }).token = fastifyToken;
      return session;
    },
  },
  pages: {
    signIn: '/login',
  },
  session: { strategy: 'jwt' },
  jwt: {
    // Use plain HS256 (same algorithm as Fastify JWT) so Fastify can verify
    // NextAuth tokens directly via the Authorization header proxy.
    // The secret must match NEXTAUTH_SECRET env var.
    maxAge: 7 * 24 * 60 * 60,
  },
});
