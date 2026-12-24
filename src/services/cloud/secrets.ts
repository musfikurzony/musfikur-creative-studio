/** As recommended by OWASP for PBKDF2 with SHA-256. Changing this locks everyone out. */
const ROUNDS = 600_000;
export const MIN_PASSWORD_LENGTH = 10;
/** Without letters and digits that look alike. */
const LETTERS = '0123456789ABCDEFGHJKMNPQRSTVWXYZ';

const hex = (buffer: ArrayBuffer) => Array.from(new Uint8Array(buffer), (byte) => byte.toString(16).padStart(2, '0')).join('');
const encode = (text: string) => new TextEncoder().encode(text);

export const cleanName = (name: string) => name.trim().toLowerCase();
export const isValidName = (name: string) => /^[a-z0-9][a-z0-9._-]{2,29}$/.test(cleanName(name));

/** What is sent instead of the password. Slow on purpose, so that guessing passwords is slow too. */
export async function passwordKey(name: string, password: string): Promise<string> {
  const material = await crypto.subtle.importKey('raw', encode(password.normalize('NFKC')), 'PBKDF2', false, ['deriveBits']);
  const salt = encode(`musfikur-creative-studio:${cleanName(name)}`);
  return hex(await crypto.subtle.deriveBits({ name: 'PBKDF2', hash: 'SHA-256', salt, iterations: ROUNDS }, material, 256));
}

/** 160 random bits, such as 7Q2M-… */
export function createRecoveryCode(): string {
  const code = Array.from(crypto.getRandomValues(new Uint8Array(32)), (byte) => LETTERS[byte % 32]).join('');
  return code.replace(/(.{4})(?=.)/g, '$1-');
}

/** Forgives spaces, small letters and letters that look like digits. */
export async function recoveryKey(name: string, code: string): Promise<string> {
  const clean = code.toUpperCase().replace(/[^0-9A-Z]/g, '').replace(/O/g, '0').replace(/[IL]/g, '1');
  return hex(await crypto.subtle.digest('SHA-256', encode(`recovery:${cleanName(name)}:${clean}`)));
}
