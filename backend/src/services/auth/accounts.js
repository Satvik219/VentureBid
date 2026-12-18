// Registration, password login aur Google login ek hi User model use karte
// hain. Prisma unique constraints races handle karti hain aur bcrypt password
// hashes banata hai. Successful account creation aur session ek transaction me commit hote hain.
import bcrypt from 'bcrypt';
import { BCRYPT_ROUNDS } from '../../constants/security.js';
import { AppError } from '../../utils/app-error.js';
import { publicUser } from '../profile/public-user.js';

const duplicateEmail = () =>
  new AppError(409, 'EMAIL_IN_USE', 'An account already uses this email.');
const existingGoogleEmail = () =>
  new AppError(
    409,
    'EXISTING_ACCOUNT',
    'An account already uses this email. Sign in using its original method.',
  );
// Missing account par bhi bcrypt comparison hota hai, taaki lookup ka timing signal kam rahe.
const dummyHash = '$2b$12$LQv3c1yqBWVHxkd0LHAkCOYz6Ttx5cY86eQBVfWz6wV1Zc0pHAUOe';

export function createAccountService(database, sessions, verifyGoogle) {
  const openSession = (user) =>
    database.$transaction((transaction) => sessions.open(transaction, user));

  async function register({ email, name, password }) {
    const passwordHash = await bcrypt.hash(password, BCRYPT_ROUNDS);
    try {
      return await database.$transaction(async (transaction) => {
        const user = await transaction.user.create({
          data: { email, name, passwordHash },
          select: publicUser,
        });
        return sessions.open(transaction, user);
      });
    } catch (error) {
      if (error.code === 'P2002') throw duplicateEmail();
      throw error;
    }
  }

  async function login({ email, password }) {
    const account = await database.user.findUnique({
      where: { email },
      select: { ...publicUser, passwordHash: true },
    });
    const matches = await bcrypt.compare(password, account?.passwordHash ?? dummyHash);
    if (!account?.passwordHash || !matches) {
      throw new AppError(401, 'INVALID_CREDENTIALS', 'Email or password is incorrect.');
    }
    const { passwordHash: _passwordHash, ...user } = account;
    return openSession(user);
  }

  async function google(credential) {
    const identity = await verifyGoogle(credential);
    const bySubject = { googleSubject: identity.subject };
    const account = await database.user.findUnique({ where: bySubject, select: publicUser });
    if (account) return openSession(account);
    if (!identity.authoritativeEmail) {
      throw new AppError(
        403,
        'GOOGLE_EMAIL_UNSUPPORTED',
        'Use a Gmail or Google Workspace account, or register with a password.',
      );
    }
    // Google Gmail ya Workspace email ka ownership verify karta hai, isliye
    // matching existing account ko isi transaction me link karke login kar sakte hain.
    try {
      return await database.$transaction(async (transaction) => {
        const matchingEmail = await transaction.user.findUnique({
          where: { email: identity.email },
          select: { ...publicUser, googleSubject: true },
        });
        let user;

        if (matchingEmail) {
          if (matchingEmail.googleSubject && matchingEmail.googleSubject !== identity.subject) {
            throw existingGoogleEmail();
          }

          if (!matchingEmail.googleSubject) {
            // Conditional update race me dusre Google subject ko overwrite hone se rokta hai.
            const linked = await transaction.user.updateMany({
              where: { id: matchingEmail.id, googleSubject: null },
              data: bySubject,
            });
            if (linked.count === 0) {
              const current = await transaction.user.findUnique({
                where: { id: matchingEmail.id },
                select: { googleSubject: true },
              });
              if (current?.googleSubject !== identity.subject) throw existingGoogleEmail();
            }
          }

          user = await transaction.user.findUnique({
            where: { id: matchingEmail.id },
            select: publicUser,
          });
        } else {
          user = await transaction.user.create({
            data: { email: identity.email, name: identity.name, ...bySubject },
            select: publicUser,
          });
        }
        return sessions.open(transaction, user);
      });
    } catch (error) {
      if (error.code !== 'P2002') throw error;
      const existing = await database.user.findUnique({ where: bySubject, select: publicUser });
      if (existing) return openSession(existing);
      throw existingGoogleEmail();
    }
  }

  return { register, login, google };
}
