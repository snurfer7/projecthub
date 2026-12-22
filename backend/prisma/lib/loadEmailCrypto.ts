import path from 'path';
import { createRequire } from 'module';

const cjsRequire = createRequire(__filename);

type EmailCryptoModule = {
  encryptSecret: (plain: string) => string;
};

/**
 * 開発（tsx / prisma/lib）と本番（dist/prisma/lib）の両方から
 * メール暗号化モジュールを読み込む。prisma の tsc は rootDir が prisma のため
 * src を静的 import できない。
 */
export function loadEmailCrypto(): EmailCryptoModule {
  const candidates = [
    path.join(__dirname, '../../dist/services/emailCrypto'),
    path.join(__dirname, '../../services/emailCrypto'),
    path.join(__dirname, '../../src/services/emailCrypto'),
  ];
  for (const candidate of candidates) {
    try {
      return cjsRequire(candidate) as EmailCryptoModule;
    } catch {
      // try next path
    }
  }
  throw new Error(
    'emailCrypto が見つかりません。先に npm run build を実行し、dist/services/emailCrypto.js を生成してください。',
  );
}
