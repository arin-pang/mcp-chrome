import { clsx, type ClassValue } from "clsx"
import { twMerge } from "tailwind-merge"

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs))
}

/**
 * 브라우저 환경 (Web Crypto API)에서 SHA-256 해시를 생성합니다.
 * @param message 해시할 문자열
 * @returns 16진수(hex)로 인코딩된 해시 문자열
 */
export async function createSha256Hash(message: string): Promise<string> {
  // 1. 문자열을 바이트 배열(Uint8Array)로 인코딩
  const encoder = new TextEncoder();
  const data = encoder.encode(message);

  // 2. crypto.subtle.digest로 해시 계산 (ArrayBuffer 반환)
  // (서비스 워커에서는 window 대신 self.crypto 사용)
  const hashBuffer = await self.crypto.subtle.digest('SHA-256', data);

  // 3. ArrayBuffer를 16진수(hex) 문자열로 변환
  const hashArray = Array.from(new Uint8Array(hashBuffer));
  const hashHex = hashArray
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');

  return hashHex;
}
