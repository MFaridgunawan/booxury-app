import { FastifyInstance } from '../types.js';
import * as bcrypt from 'bcrypt';

async function authGuard(fastify: FastifyInstance, request: Parameters<typeof fastify.authenticate>[0]) {
  try {
    await request.jwtVerify();
  } catch {
    throw { code: 'UNAUTHORIZED', statusCode: 401 };
  }
}

export async function authPlugin(fastify: FastifyInstance) {
  fastify.patch('/api/users/me', {
    preHandler: [async (req) => authGuard(fastify, req)],
  }, async (req, reply) => {
    const userId = (req.user as { id: string }).id;
    const { name, email } = req.body as { name?: string; email?: string };

    if (!name?.trim() || !email?.trim()) {
      return reply.status(400).send({
        error: { code: 'VALIDATION_FAILED', message: 'Nama dan email wajib diisi.' },
      });
    }

    const normalizedName = name.trim();
    const normalizedEmail = email.trim().toLowerCase();

    const existingUser = await fastify.prisma.user.findUnique({ where: { email: normalizedEmail } });
    if (existingUser && existingUser.id !== userId) {
      return reply.status(409).send({
        error: { code: 'VALIDATION_FAILED', message: 'Email sudah digunakan oleh akun lain.' },
      });
    }

    const updatedUser = await fastify.prisma.user.update({
      where: { id: userId },
      data: {
        name: normalizedName,
        email: normalizedEmail,
      },
    });

    return {
      user: {
        id: updatedUser.id,
        name: updatedUser.name,
        email: updatedUser.email,
        role: updatedUser.role.toLowerCase(),
      },
    };
  });

  fastify.post('/api/auth/register', async (req, reply) => {
    const { name, email, password } = req.body as { name?: string; email?: string; password?: string };

    if (!name?.trim() || !email || !password) {
      return reply.status(400).send({
        error: { code: 'VALIDATION_FAILED', message: 'Name, email, and password are required' },
      });
    }

    const normalizedEmail = email.trim().toLowerCase();
    if (password.length < 6) {
      return reply.status(400).send({
        error: { code: 'VALIDATION_FAILED', message: 'Password must be at least 6 characters long' },
      });
    }

    const existingUser = await fastify.prisma.user.findUnique({ where: { email: normalizedEmail } });
    if (existingUser) {
      return reply.status(409).send({
        error: { code: 'VALIDATION_FAILED', message: 'Email already registered' },
      });
    }

    const passwordHash = await bcrypt.hash(password, 10);

    const user = await fastify.prisma.user.create({
      data: {
        name: name.trim(),
        email: normalizedEmail,
        passwordHash,
        role: 'CUSTOMER',
      },
    });

    return {
      user: {
        id: user.id,
        name: user.name,
        email: user.email,
        role: user.role.toLowerCase(),
      },
    };
  });

  fastify.post('/api/auth/login', async (req, reply) => {
    const { email, password } = req.body as { email?: string; password?: string };

    if (!email || !password) {
      return reply.status(400).send({ error: { code: 'VALIDATION_FAILED', message: 'Email and password required' } });
    }

    const user = await fastify.prisma.user.findUnique({ where: { email } });
    if (!user) {
      return reply.status(401).send({ error: { code: 'UNAUTHORIZED', message: 'Invalid credentials' } });
    }

    const valid = await bcrypt.compare(password, user.passwordHash);
    if (!valid) {
      return reply.status(401).send({ error: { code: 'UNAUTHORIZED', message: 'Invalid credentials' } });
    }

    const token = fastify.jwt.sign(
      { id: user.id, email: user.email, role: user.role.toLowerCase() },
      { expiresIn: '7d' }
    );

    return { user: { id: user.id, email: user.email, name: user.name, role: user.role.toLowerCase() }, token };
  });
}
